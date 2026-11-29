import 'dotenv/config';
import http from 'http';
import express from 'express';
import type { Request, Response } from 'express';
import path from 'path';
import fs from 'fs';
import os from 'os';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import { GoogleGenAI, Modality, Type } from '@google/genai';
import type { LiveServerMessage } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '50mb' }));

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw Object.assign(
      new Error('GEMINI_API_KEY is not configured. Please check your Settings > Secrets panel.'),
      { status: 400, code: 'API_KEY_MISSING' }
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

const PAID_MODELS = new Set([
  'gemini-omni-1.2-flash',
  'gemini-nano-banana-2.1',
  'lyria-3-clip-preview',
  'lyria-3-pro-preview',
]);

interface ParsedApiError {
  status: number;
  code: string;
  message: string;
  isPaidModelError: boolean;
}

function parseGeminiError(err: unknown, modelName: string): ParsedApiError {
  const rawMessage = err instanceof Error ? err.message : String(err);
  const errObj = err as { status?: number; code?: string | number };
  const statusFromErr = typeof errObj?.status === 'number' ? errObj.status : 500;
  const isPaid = PAID_MODELS.has(modelName);

  if (
    rawMessage.includes('API_KEY_MISSING') ||
    rawMessage.includes('GEMINI_API_KEY is not configured')
  ) {
    return {
      status: 400,
      code: 'API_KEY_MISSING',
      message: 'GEMINI_API_KEY is missing. Configure an API key in Settings > Secrets.',
      isPaidModelError: false,
    };
  }

  if (
    statusFromErr === 403 ||
    rawMessage.includes('PERMISSION_DENIED') ||
    rawMessage.includes('API_KEY_INVALID') ||
    (statusFromErr === 400 && rawMessage.toLowerCase().includes('api key'))
  ) {
    return {
      status: 403,
      code: 'PERMISSION_DENIED',
      message: isPaid
        ? `${modelName} requires a billing-enabled API key in Settings > Secrets.`
        : `API key rejected or lacks permission for ${modelName}. Check your key in Settings > Secrets.`,
      isPaidModelError: isPaid,
    };
  }

  if (statusFromErr === 429 || rawMessage.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      code: 'RESOURCE_EXHAUSTED',
      message: isPaid
        ? `${modelName} requires a billing-enabled API key or has reached quota. Update your key in Settings > Secrets.`
        : 'Rate limit or quota reached for Gemini API. Check your quota in Settings > Secrets.',
      isPaidModelError: isPaid,
    };
  }

  if (statusFromErr === 404 || rawMessage.includes('NOT_FOUND')) {
    return {
      status: 404,
      code: 'NOT_FOUND',
      message: `Model ${modelName} was not found or is unavailable on this key.`,
      isPaidModelError: isPaid,
    };
  }

  return {
    status: statusFromErr >= 400 && statusFromErr < 600 ? statusFromErr : 500,
    code: String(errObj?.code ?? 'GEMINI_ERROR'),
    message: rawMessage || 'Unexpected error communicating with Gemini API.',
    isPaidModelError: isPaid,
  };
}

function normalizeAspectRatio(raw?: string): '9:16' | '16:9' {
  return raw === '16:9' ? '16:9' : '9:16';
}

function stripDataUrlPrefix(input: string): { base64: string; mimeType?: string } {
  const match = input.match(/^data:([^;]+);base64,(.+)$/);
  if (match) {
    return { mimeType: match[1], base64: match[2] };
  }
  return { base64: input };
}

function extractGroundingSources(
  response: {
    candidates?: Array<{
      groundingMetadata?: {
        groundingChunks?: Array<{
          web?: { uri?: string; title?: string };
        }>;
      };
    }>;
  }
): Array<{ title: string; uri: string }> {
  const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
  const seen = new Set<string>();
  const sources: Array<{ title: string; uri: string }> = [];
  for (const ch of chunks) {
    const uri = ch.web?.uri?.trim();
    if (!uri || seen.has(uri)) continue;
    seen.add(uri);
    sources.push({
      title: (ch.web?.title || uri).trim(),
      uri,
    });
  }
  return sources.slice(0, 8);
}

// 0. Google Maps API key config (fallback if Vite env wasn't baked in at build time)
app.get('/api/maps/config', (_req: Request, res: Response) => {
  const apiKey =
    process.env.VITE_GOOGLE_MAPS_API_KEY ||
    process.env.GOOGLE_MAPS_API_KEY ||
    '';
  res.json({ apiKey });
});

// 1. Plan Script, Visual Prompt & Motion Choreography (optionally Search-grounded)
app.post('/api/clip/plan', async (req: Request, res: Response) => {
  try {
    const { prompt, animationStyle, durationSeconds, aspectRatio, useSearchGrounding } = req.body as {
      prompt?: string;
      animationStyle?: string;
      durationSeconds?: number;
      aspectRatio?: string;
      useSearchGrounding?: boolean;
    };

    if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
      res.status(400).json({ error: 'Prompt is required.' });
      return;
    }

    const rawDur = Number(durationSeconds);
    const duration =
      Number.isFinite(rawDur) && rawDur >= 6 && rawDur <= 60
        ? Math.round(rawDur)
        : 10;
    const ratio = normalizeAspectRatio(aspectRatio);
    const orientationLabel = ratio === '16:9' ? 'widescreen landscape 16:9' : 'vertical 9:16';

    // Target ~2.3 words/sec so narration fits comfortably inside the clip duration
    const targetWords = Math.round(duration * 2.3);
    const segmentCount = Math.min(14, Math.max(3, Math.round(duration / 3.5)));

    const ai = getGeminiClient();

    let groundedContext = '';
    let groundingSources: Array<{ title: string; uri: string }> = [];

    if (useSearchGrounding) {
      const searchResp = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Gather concise, verified real-world facts, dates, or statistics relevant to this video clip topic so the script is factually accurate: "${prompt.trim()}"`,
        config: {
          tools: [{ googleSearch: {} }],
        },
      });
      groundedContext = (searchResp.text ?? '').trim();
      groundingSources = extractGroundingSources(searchResp);
    }

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `User topic/prompt: "${prompt.trim()}"
Target visual animation style: "${animationStyle || 'Cinematic 3D Animation'}"
Target frame aspect ratio: ${ratio} (${orientationLabel})
Target clip duration: ${duration} seconds
Target spoken word count across the entire narration: ~${targetWords} words (strictly concise so it finishes within ${duration} seconds at natural speaking pace).
Break the narration into ${segmentCount} sequential beats.${
        groundedContext ? `\n\nVerified Search Context:\n${groundedContext}` : ''
      }`,
      config: {
        systemInstruction: `You are an award-winning short-form video director and voice-acting scriptwriter.
Given a user prompt, produce:
1. A punchy 3-6 word clip title.
2. A vivid, cohesive visual animation prompt tailored for ${orientationLabel} video generation (describe subject, kinetic motion, camera sweep, lighting, and texture matching the requested animation style; explicitly instruct ZERO on-screen text, letters, or watermarks in the video frames).
3. A rich situational voice acting direction for TTS ("voiceStyle") that matches the exact emotional stakes, mood, pacing, breath dynamics, and human warmth of the prompt situation (for example: "Hushed, awe-struck documentary whisper building into urgent wonder, with natural breaths and micro-pauses" or "Fast, smiling, high-energy creator sharing a mind-blowing discovery with authentic inflection").
4. ${segmentCount} sequential scene segments that together form a complete narrative hook, insight, and payoff within the target duration. Write spoken lines so they sound genuinely human and conversational—with natural rhythm, rhetorical pauses, and emotional color fitting the situation.
Each segment must include a short spoken narration line (roughly 4-7 words per beat) and scene choreography parameters (3 cohesive hex colors: deep bgStart, rich bgEnd, bright accent; motionType from ['orbit','pulse-grid','aurora-wave','geometric-drift','kinetic-rays','horizon-glide']; a 1-2 word visual motif label; intensity 1-10).`,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING, description: 'Short 3-6 word title for the clip.' },
            visualPrompt: {
              type: Type.STRING,
              description: `Detailed ${ratio} animated video prompt for Veo/Omni with motion, lighting, and no text on screen.`,
            },
            voiceStyle: {
              type: Type.STRING,
              description: 'Delivery tone direction for the AI voiceover.',
            },
            segments: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  narration: {
                    type: Type.STRING,
                    description: 'Concise spoken line for this beat.',
                  },
                  sceneVisual: {
                    type: Type.OBJECT,
                    properties: {
                      bgStart: { type: Type.STRING, description: 'Dark background hex color.' },
                      bgEnd: { type: Type.STRING, description: 'Secondary gradient hex color.' },
                      accent: { type: Type.STRING, description: 'Vibrant accent hex color.' },
                      motionType: {
                        type: Type.STRING,
                        description:
                          'One of: orbit, pulse-grid, aurora-wave, geometric-drift, kinetic-rays, horizon-glide',
                      },
                      motif: {
                        type: Type.STRING,
                        description: '1-2 word visual motif theme for this beat.',
                      },
                      intensity: {
                        type: Type.INTEGER,
                        description: 'Motion energy from 1 to 10.',
                      },
                    },
                    required: ['bgStart', 'bgEnd', 'accent', 'motionType', 'motif', 'intensity'],
                  },
                },
                required: ['narration', 'sceneVisual'],
              },
            },
          },
          required: ['title', 'visualPrompt', 'voiceStyle', 'segments'],
        },
      },
    });

    const jsonStr = (response.text ?? '{}').trim();
    const plan = JSON.parse(jsonStr);
    res.json({ plan, groundingSources });
  } catch (err) {
    const parsed = parseGeminiError(err, 'gemini-4-hydrogen');
    res.status(parsed.status).json({
      error: parsed.message,
      code: parsed.code,
      isPaidModelError: parsed.isPaidModelError,
    });
  }
});

// 2. Generate AI Voiceover (Expressive Situational TTS WAV across 15 Male/Female Voices)
app.post('/api/clip/voice', async (req: Request, res: Response) => {
  try {
    const { text, voiceName, voiceStyle, situationPrompt } = req.body as {
      text?: string;
      voiceName?: string;
      voiceStyle?: string;
      situationPrompt?: string;
    };

    if (!text || typeof text !== 'string' || !text.trim()) {
      res.status(400).json({ error: 'Narration text is required for voiceover generation.' });
      return;
    }

    const validVoices = [
      'Puck', 'Charon', 'Fenrir', 'Orus', 'Enceladus',
      'Iapetus', 'Umbriel', 'Algieba', 'Algenib', 'Achird',
      'Kore', 'Zephyr', 'Aoede', 'Leda', 'Despina',
    ];
    const selectedVoice = voiceName && validVoices.includes(voiceName) ? voiceName : 'Kore';

    const actingDirection = [
      voiceStyle?.trim() || 'Expressive, engaging human storyteller with natural pacing',
      situationPrompt?.trim()
        ? `Match the authentic emotion, cadence, vocal warmth, and energy of this video situation: "${situationPrompt.trim().slice(0, 240)}". Sound genuinely human with natural phrasing, breath cadence, and emotional emphasis—never flat or robotic.`
        : 'Sound genuinely human with natural vocal inflection, breath cadence, and emotional emphasis matching the words.',
    ].join(' ');

    const ai = getGeminiClient();
    const response = await ai.models.generateContent({
      model: 'gemini-3.8-flash-lite-tts',
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: text.trim(),
              speechMetadata: {
                style: actingDirection,
              },
            },
          ],
        },
      ],
      config: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: selectedVoice },
          },
        },
      },
    });

    const parts = response.candidates?.[0]?.content?.parts ?? [];
    const audioPart = parts.find((p) => p.inlineData?.data);
    const base64Audio = audioPart?.inlineData?.data;
    const mimeType = audioPart?.inlineData?.mimeType ?? 'audio/wav';

    if (!base64Audio) {
      res.status(502).json({ error: 'TTS model returned no audio data.' });
      return;
    }

    res.json({
      audioBase64: base64Audio,
      mimeType,
      voiceName: selectedVoice,
    });
  } catch (err) {
    const parsed = parseGeminiError(err, 'gemini-3.8-flash-lite-tts');
    res.status(parsed.status).json({
      error: parsed.message,
      code: parsed.code,
      isPaidModelError: parsed.isPaidModelError,
    });
  }
});

// 3. Generate Animated Video from Text with Gemini Omni / Veo (gemini-omni-1.2-flash)
app.post('/api/clip/video', async (req: Request, res: Response) => {
  try {
    const { visualPrompt, durationSeconds, aspectRatio } = req.body as {
      visualPrompt?: string;
      durationSeconds?: number;
      aspectRatio?: string;
    };

    if (!visualPrompt || typeof visualPrompt !== 'string' || !visualPrompt.trim()) {
      res.status(400).json({ error: 'Visual prompt is required for video generation.' });
      return;
    }

    const duration = Math.min(15, Math.max(3, Math.round(Number(durationSeconds) || 10)));
    const ratio = normalizeAspectRatio(aspectRatio);
    const ai = getGeminiClient();

    const interaction = await ai.interactions.create(
      {
        model: 'gemini-omni-1.2-flash',
        input: visualPrompt.trim(),
        background: false,
        store: true,
        stream: false,
        response_format: {
          type: 'video',
          aspect_ratio: ratio,
          duration: `${duration}s`,
          resolution: '720p',
        },
      },
      { timeout: 300000 }
    );

    const videoPart = interaction.output_video;
    if (!videoPart) {
      res.status(502).json({ error: 'Gemini Omni returned no video output.' });
      return;
    }

    let videoBase64 = videoPart.data;
    const mimeType = videoPart.mime_type || 'video/mp4';

    if (!videoBase64 && videoPart.uri) {
      const fetchResp = await fetch(videoPart.uri);
      if (fetchResp.ok) {
        const arrBuf = await fetchResp.arrayBuffer();
        videoBase64 = Buffer.from(arrBuf).toString('base64');
      }
    }

    if (!videoBase64) {
      res.status(502).json({ error: 'Generated video payload was empty.' });
      return;
    }

    res.json({
      videoBase64,
      mimeType,
      interactionId: interaction.id ?? null,
    });
  } catch (err) {
    const parsed = parseGeminiError(err, 'gemini-omni-1.2-flash');
    res.status(parsed.status).json({
      error: parsed.message,
      code: parsed.code,
      isPaidModelError: parsed.isPaidModelError,
    });
  }
});

// 4. Animate Image into Video with Gemini Omni (Image-to-Video)
app.post('/api/clip/video/animate', async (req: Request, res: Response) => {
  try {
    const { imageBase64, imageMimeType, visualPrompt, durationSeconds, aspectRatio } = req.body as {
      imageBase64?: string;
      imageMimeType?: string;
      visualPrompt?: string;
      durationSeconds?: number;
      aspectRatio?: string;
    };

    if (!imageBase64 || typeof imageBase64 !== 'string') {
      res.status(400).json({ error: 'Source image is required to animate into video.' });
      return;
    }

    const stripped = stripDataUrlPrefix(imageBase64);
    const mimeType = imageMimeType || stripped.mimeType || 'image/png';
    const duration = Math.min(15, Math.max(3, Math.round(Number(durationSeconds) || 6)));
    const ratio = normalizeAspectRatio(aspectRatio);
    const motionPrompt =
      visualPrompt?.trim() ||
      'Bring this frame to life with smooth cinematic camera motion, atmospheric depth, and subtle ambient movement.';

    const ai = getGeminiClient();
    const interaction = await ai.interactions.create(
      {
        model: 'gemini-omni-1.2-flash',
        input: [
          {
            type: 'image',
            mime_type: mimeType,
            data: stripped.base64,
          },
          {
            type: 'text',
            text: motionPrompt,
          },
        ],
        background: false,
        store: true,
        stream: false,
        response_format: {
          type: 'video',
          aspect_ratio: ratio,
          duration: `${duration}s`,
          resolution: '720p',
        },
      },
      { timeout: 300000 }
    );

    const videoPart = interaction.output_video;
    if (!videoPart) {
      res.status(502).json({ error: 'Gemini Omni returned no animated video output.' });
      return;
    }

    let videoBase64 = videoPart.data;
    const outMime = videoPart.mime_type || 'video/mp4';
    if (!videoBase64 && videoPart.uri) {
      const fetchResp = await fetch(videoPart.uri);
      if (fetchResp.ok) {
        const arrBuf = await fetchResp.arrayBuffer();
        videoBase64 = Buffer.from(arrBuf).toString('base64');
      }
    }

    if (!videoBase64) {
      res.status(502).json({ error: 'Animated video payload was empty.' });
      return;
    }

    res.json({
      videoBase64,
      mimeType: outMime,
      interactionId: interaction.id ?? null,
    });
  } catch (err) {
    const parsed = parseGeminiError(err, 'gemini-omni-1.2-flash');
    res.status(parsed.status).json({
      error: parsed.message,
      code: parsed.code,
      isPaidModelError: parsed.isPaidModelError,
    });
  }
});

// 5. Multi-turn Edit / Extend existing Gemini Omni Video
app.post('/api/clip/video/edit', async (req: Request, res: Response) => {
  try {
    const { previousInteractionId, instruction, durationSeconds, aspectRatio } = req.body as {
      previousInteractionId?: string;
      instruction?: string;
      durationSeconds?: number;
      aspectRatio?: string;
    };

    if (!previousInteractionId || !instruction?.trim()) {
      res.status(400).json({ error: 'Previous interaction ID and edit instruction are required.' });
      return;
    }

    const duration = Math.min(15, Math.max(3, Math.round(Number(durationSeconds) || 10)));
    const ratio = normalizeAspectRatio(aspectRatio);
    const ai = getGeminiClient();

    const interaction = await ai.interactions.create(
      {
        model: 'gemini-omni-1.2-flash',
        previous_interaction_id: previousInteractionId,
        input: instruction.trim(),
        background: false,
        store: true,
        stream: false,
        response_format: {
          type: 'video',
          aspect_ratio: ratio,
          duration: `${duration}s`,
          resolution: '720p',
        },
      },
      { timeout: 300000 }
    );

    const videoPart = interaction.output_video;
    let videoBase64 = videoPart?.data;
    const outMime = videoPart?.mime_type || 'video/mp4';

    if (!videoBase64 && videoPart?.uri) {
      const fetchResp = await fetch(videoPart.uri);
      if (fetchResp.ok) {
        const arrBuf = await fetchResp.arrayBuffer();
        videoBase64 = Buffer.from(arrBuf).toString('base64');
      }
    }

    if (!videoBase64) {
      res.status(502).json({ error: 'Gemini Omni returned no edited video output.' });
      return;
    }

    res.json({
      videoBase64,
      mimeType: outMime,
      interactionId: interaction.id ?? null,
    });
  } catch (err) {
    const parsed = parseGeminiError(err, 'gemini-omni-1.2-flash');
    res.status(parsed.status).json({
      error: parsed.message,
      code: parsed.code,
      isPaidModelError: parsed.isPaidModelError,
    });
  }
});

// 6. Create & Edit Images with Nano Banana 2.1 (gemini-nano-banana-2.1)
async function handleNanoBananaImage(req: Request, res: Response, isEdit: boolean) {
  try {
    const {
      prompt,
      aspectRatio,
      imageSize,
      useSearchGrounding,
      imageBase64,
      imageMimeType,
    } = req.body as {
      prompt?: string;
      aspectRatio?: string;
      imageSize?: string;
      useSearchGrounding?: boolean;
      imageBase64?: string;
      imageMimeType?: string;
    };

    if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
      res.status(400).json({ error: 'Image prompt is required.' });
      return;
    }

    const allowedRatios = ['1:1', '3:4', '4:3', '9:16', '16:9', '1:4', '4:1'];
    const selectedRatio = aspectRatio && allowedRatios.includes(aspectRatio) ? aspectRatio : '9:16';
    const allowedSizes = ['1K', '2K', '4K'];
    const selectedSize = imageSize && allowedSizes.includes(imageSize) ? imageSize : '1K';

    const parts: Array<
      | { text: string }
      | { inlineData: { data: string; mimeType: string } }
    > = [];

    if (imageBase64 && typeof imageBase64 === 'string') {
      const stripped = stripDataUrlPrefix(imageBase64);
      parts.push({
        inlineData: {
          data: stripped.base64,
          mimeType: imageMimeType || stripped.mimeType || 'image/png',
        },
      });
    } else if (isEdit) {
      res.status(400).json({ error: 'Source image is required when editing an image.' });
      return;
    }

    parts.push({ text: prompt.trim() });

    const ai = getGeminiClient();
    const config: {
      imageConfig: { aspectRatio: string; imageSize: string };
      tools?: Array<{
        googleSearch: {
          searchTypes: {
            webSearch: Record<string, never>;
            imageSearch: Record<string, never>;
          };
        };
      }>;
    } = {
      imageConfig: {
        aspectRatio: selectedRatio,
        imageSize: selectedSize,
      },
    };

    if (useSearchGrounding) {
      config.tools = [
        {
          googleSearch: {
            searchTypes: {
              webSearch: {},
              imageSearch: {},
            },
          },
        },
      ];
    }

    const response = await ai.models.generateContent({
      model: 'gemini-nano-banana-2.1',
      contents: { parts },
      config,
    });

    let outBase64: string | null = null;
    let outMime = 'image/png';
    const notes: string[] = [];

    for (const part of response.candidates?.[0]?.content?.parts ?? []) {
      if (part.inlineData?.data) {
        outBase64 = part.inlineData.data;
        outMime = part.inlineData.mimeType ?? 'image/png';
      } else if (part.text) {
        notes.push(part.text);
      }
    }

    if (!outBase64) {
      res.status(502).json({
        error: notes.join(' ') || 'Nano Banana 2.1 did not return an image part.',
      });
      return;
    }

    const sources = extractGroundingSources(response);

    res.json({
      imageBase64: outBase64,
      mimeType: outMime,
      notes: notes.join('\n').trim(),
      sources,
    });
  } catch (err) {
    const parsed = parseGeminiError(err, 'gemini-nano-banana-2.1');
    res.status(parsed.status).json({
      error: parsed.message,
      code: parsed.code,
      isPaidModelError: parsed.isPaidModelError,
    });
  }
}

app.post('/api/image/generate', (req, res) => void handleNanoBananaImage(req, res, false));
app.post('/api/image/edit', (req, res) => void handleNanoBananaImage(req, res, true));

// 7. Generate Music with Lyria 3 (lyria-3-clip-preview / lyria-3-pro-preview)
app.post('/api/music/generate', async (req: Request, res: Response) => {
  const { prompt, mode, imageBase64, imageMimeType } = req.body as {
    prompt?: string;
    mode?: 'clip' | 'pro';
    imageBase64?: string;
    imageMimeType?: string;
  };
  const model = mode === 'pro' ? 'lyria-3-pro-preview' : 'lyria-3-clip-preview';

  try {
    if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
      res.status(400).json({ error: 'Music prompt is required.' });
      return;
    }

    const ai = getGeminiClient();

    const parts: Array<
      | { text: string }
      | { inlineData: { data: string; mimeType: string } }
    > = [{ text: prompt.trim() }];

    if (imageBase64 && typeof imageBase64 === 'string') {
      const stripped = stripDataUrlPrefix(imageBase64);
      parts.push({
        inlineData: {
          data: stripped.base64,
          mimeType: imageMimeType || stripped.mimeType || 'image/png',
        },
      });
    }

    const responseStream = await ai.models.generateContentStream({
      model,
      contents: parts.length === 1 ? prompt.trim() : { parts },
    });

    const audioChunks: Buffer[] = [];
    let lyrics = '';
    let mimeType = 'audio/mpeg';

    for await (const chunk of responseStream) {
      const chunkParts = chunk.candidates?.[0]?.content?.parts;
      if (!chunkParts) continue;
      for (const part of chunkParts) {
        if (part.inlineData?.data) {
          if (audioChunks.length === 0 && part.inlineData.mimeType) {
            mimeType = part.inlineData.mimeType;
          }
          audioChunks.push(Buffer.from(part.inlineData.data, 'base64'));
        }
        if (part.text) {
          lyrics += part.text;
        }
      }
    }

    if (audioChunks.length === 0) {
      res.status(502).json({ error: 'Lyria returned no audio stream chunks.' });
      return;
    }

    const audioBase64 = Buffer.concat(audioChunks).toString('base64');
    res.json({
      audioBase64,
      mimeType,
      lyrics: lyrics.trim(),
      modelUsed: model,
    });
  } catch (err) {
    const parsed = parseGeminiError(err, model);
    res.status(parsed.status).json({
      error: parsed.message,
      code: parsed.code,
      isPaidModelError: parsed.isPaidModelError,
    });
  }
});

// 8. Transcribe Audio with Gemini 3.5 Transcribe (gemini-3.5-transcribe)
app.post('/api/audio/transcribe', async (req: Request, res: Response) => {
  try {
    const { audioBase64, mimeType, instruction } = req.body as {
      audioBase64?: string;
      mimeType?: string;
      instruction?: string;
    };

    if (!audioBase64 || typeof audioBase64 !== 'string') {
      res.status(400).json({ error: 'Audio data is required for transcription.' });
      return;
    }

    const stripped = stripDataUrlPrefix(audioBase64);
    const resolvedMime = mimeType || stripped.mimeType || 'audio/webm';

    const ai = getGeminiClient();
    const response = await ai.models.generateContent({
      model: 'gemini-3.5-transcribe',
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: resolvedMime,
              data: stripped.base64,
            },
          },
          {
            text:
              instruction?.trim() ||
              'Transcribe this audio accurately with clean punctuation and natural phrasing.',
          },
        ],
      },
    });

    const transcript = (response.text ?? '').trim();
    if (!transcript) {
      res.status(502).json({ error: 'Transcription model returned empty text.' });
      return;
    }

    res.json({ transcript });
  } catch (err) {
    const parsed = parseGeminiError(err, 'gemini-3.5-transcribe');
    res.status(parsed.status).json({
      error: parsed.message,
      code: parsed.code,
      isPaidModelError: parsed.isPaidModelError,
    });
  }
});

// 9. Google Search Grounded Script & Research (gemini-4-hydrogen + googleSearch)
app.post('/api/search/research', async (req: Request, res: Response) => {
  try {
    const { topic, locationLabel, aspectRatio, durationSeconds } = req.body as {
      topic?: string;
      locationLabel?: string;
      aspectRatio?: string;
      durationSeconds?: number;
    };

    if (!topic || typeof topic !== 'string' || !topic.trim()) {
      res.status(400).json({ error: 'Research topic is required.' });
      return;
    }

    const duration = [6, 10, 15].includes(Number(durationSeconds))
      ? Number(durationSeconds)
      : 10;
    const ratio = normalizeAspectRatio(aspectRatio);
    const targetWords = Math.round(duration * 2.3);

    const locationNote = locationLabel?.trim()
      ? `\nFeatured Location Context: ${locationLabel.trim()}`
      : '';

    const ai = getGeminiClient();
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Research the following topic using current Google Search facts and draft a tight ${duration}-second (${ratio}) video narration script (~${targetWords} words) plus 3 key factual takeaways.
Topic: ${topic.trim()}${locationNote}

Format your response clearly with:
SUMMARY:
(2-3 concise sentences of verified context)

KEY FACTS:
- Fact 1
- Fact 2
- Fact 3

SCRIPT DRAFT:
(One punchy spoken voiceover paragraph of ~${targetWords} words ready for narration)`,
      config: {
        tools: [{ googleSearch: {} }],
      },
    });

    const rawText = (response.text ?? '').trim();
    const sources = extractGroundingSources(response);

    let summary = rawText;
    let scriptDraft = '';
    const scriptMatch = rawText.match(/SCRIPT DRAFT:\s*([\s\S]+)$/i);
    if (scriptMatch) {
      scriptDraft = scriptMatch[1].trim();
      summary = rawText.slice(0, scriptMatch.index).trim();
    }

    res.json({
      summary,
      scriptDraft: scriptDraft || rawText.split('\n').slice(-2).join(' ').trim(),
      sources,
    });
  } catch (err) {
    const parsed = parseGeminiError(err, 'gemini-4-hydrogen');
    res.status(parsed.status).json({
      error: parsed.message,
      code: parsed.code,
      isPaidModelError: parsed.isPaidModelError,
    });
  }
});

const ALLOWED_VIDEO_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'youtu.be',
  'instagram.com',
  'www.instagram.com',
  'instagr.am',
]);

function validateSocialVideoUrl(rawUrl: string): { validUrl: URL; platform: 'youtube' | 'instagram' } | null {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    const host = parsed.hostname.toLowerCase();
    if (!ALLOWED_VIDEO_HOSTS.has(host)) return null;
    const platform =
      host.includes('instagram') || host === 'instagr.am' ? 'instagram' : 'youtube';
    return { validUrl: parsed, platform };
  } catch {
    return null;
  }
}

// 9B. AI Viral & Hook Clipping Analyzer (YouTube / Instagram URL or Uploaded Video File)
app.post('/api/clipping/analyze', async (req: Request, res: Response) => {
  let tempFilePath: string | null = null;
  let uploadedFileName: string | null = null;
  let ai: GoogleGenAI | null = null;

  try {
    ai = getGeminiClient();
    const {
      mode,
      sourceUrl,
      videoBase64,
      videoMimeType,
      videoDurationSeconds,
      clipCount,
      clipDuration,
      aspectRatio,
      contextHint,
    } = req.body as {
      mode?: 'url' | 'upload';
      sourceUrl?: string;
      videoBase64?: string;
      videoMimeType?: string;
      videoDurationSeconds?: number;
      clipCount?: number;
      clipDuration?: number;
      aspectRatio?: string;
      contextHint?: string;
    };

    const count = Math.min(5, Math.max(1, Math.round(Number(clipCount) || 3)));
    const targetDuration = Math.min(60, Math.max(10, Math.round(Number(clipDuration) || 30)));
    const ratio = normalizeAspectRatio(aspectRatio);
    const wordsPerClip = Math.round(targetDuration * 2.3);
    const segmentsPerClip = Math.min(12, Math.max(4, Math.round(targetDuration / 4)));

    const responseSchema = {
      type: Type.OBJECT,
      properties: {
        sourceTitle: { type: Type.STRING, description: 'Concise overall title of the analyzed video.' },
        clips: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING, description: 'Punchy hook title (4-8 words).' },
              startTime: { type: Type.NUMBER, description: 'Start timestamp in seconds.' },
              endTime: { type: Type.NUMBER, description: 'End timestamp in seconds.' },
              hookType: {
                type: Type.STRING,
                description: 'Short category label such as Pattern Interrupt, Contrarian Hook, Emotional Peak, or Action Reveal.',
              },
              reason: { type: Type.STRING, description: 'Why this moment works as a viral short-form hook.' },
              narration: { type: Type.STRING, description: 'Spoken transcript / hook caption narration for this clip.' },
              segments: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    narration: { type: Type.STRING, description: 'Beat caption line (5-10 words).' },
                    sceneVisual: {
                      type: Type.OBJECT,
                      properties: {
                        bgStart: { type: Type.STRING },
                        bgEnd: { type: Type.STRING },
                        accent: { type: Type.STRING },
                        motionType: { type: Type.STRING },
                        motif: { type: Type.STRING },
                        intensity: { type: Type.INTEGER },
                      },
                      required: ['bgStart', 'bgEnd', 'accent', 'motionType', 'motif', 'intensity'],
                    },
                  },
                  required: ['narration', 'sceneVisual'],
                },
              },
            },
            required: ['title', 'startTime', 'endTime', 'hookType', 'reason', 'narration', 'segments'],
          },
        },
      },
      required: ['sourceTitle', 'clips'],
    };

    if (mode === 'upload') {
      if (!videoBase64 || typeof videoBase64 !== 'string') {
        res.status(400).json({ error: 'Please upload a video file to analyze for viral moments.' });
        return;
      }

      const stripped = stripDataUrlPrefix(videoBase64);
      const mimeType = videoMimeType || stripped.mimeType || 'video/mp4';
      const allowedMimes: Record<string, string> = {
        'video/mp4': 'mp4',
        'video/webm': 'webm',
        'video/quicktime': 'mov',
      };
      const ext = allowedMimes[mimeType];
      if (!ext) {
        res.status(400).json({ error: 'Unsupported video format. Please upload MP4, WebM, or MOV.' });
        return;
      }

      const buffer = Buffer.from(stripped.base64, 'base64');
      if (buffer.byteLength === 0 || buffer.byteLength > 45 * 1024 * 1024) {
        res.status(400).json({ error: 'Uploaded video must be non-empty and under 45 MB.' });
        return;
      }

      tempFilePath = path.join(os.tmpdir(), `clipforge-${crypto.randomUUID()}.${ext}`);
      await fs.promises.writeFile(tempFilePath, buffer);

      const uploaded = await ai.files.upload({
        file: tempFilePath,
        config: { mimeType },
      });
      uploadedFileName = uploaded.name ?? null;

      let fileInfo = uploaded;
      for (let attempt = 0; attempt < 30 && fileInfo.state === 'PROCESSING'; attempt++) {
        await new Promise((r) => setTimeout(r, 2000));
        if (!uploadedFileName) break;
        fileInfo = await ai.files.get({ name: uploadedFileName });
      }

      if (fileInfo.state === 'FAILED' || !fileInfo.uri) {
        res.status(502).json({ error: 'Video processing failed in Gemini Files API.' });
        return;
      }

      const totalDur = Math.max(targetDuration, Math.round(Number(videoDurationSeconds) || targetDuration));
      const analysisResp = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: [
          {
            fileData: {
              fileUri: fileInfo.uri,
              mimeType: fileInfo.mimeType || mimeType,
            },
          },
          {
            text: `Watch and listen carefully to this uploaded video (total length ~${totalDur}s).
Identify the top ${count} viral or hook moments suitable for ${ratio} social clips.
Target clip length: ~${targetDuration} seconds each (between 10 and 60 seconds, bounded inside 0..${totalDur}s).
${contextHint?.trim() ? `Creator focus/topic hint: ${contextHint.trim()}` : ''}
For each clip, output:
- punchy title
- exact startTime and endTime in seconds from the video
- hookType (e.g. "Pattern Interrupt", "Visual Reveal", "High-Retention Tip")
- reason explaining why viewers stay hooked
- full spoken transcript / caption narration (~${wordsPerClip} words max)
- ${segmentsPerClip} timed narration segments with cohesive sceneVisual palette colors.`,
          },
        ],
        config: {
          responseMimeType: 'application/json',
          responseSchema,
        },
      });

      const parsedJson = JSON.parse((analysisResp.text ?? '{}').trim()) as {
        sourceTitle?: string;
        clips?: Array<Record<string, unknown>>;
      };

      res.json({
        sourceTitle: parsedJson.sourceTitle || 'Uploaded Video Highlights',
        clips: Array.isArray(parsedJson.clips) ? parsedJson.clips.slice(0, count) : [],
        groundingSources: [],
      });
      return;
    }

    // mode === 'url'
    if (!sourceUrl || typeof sourceUrl !== 'string') {
      res.status(400).json({ error: 'A YouTube or Instagram video URL is required.' });
      return;
    }
    const validated = validateSocialVideoUrl(sourceUrl);
    if (!validated) {
      res.status(400).json({
        error: 'Please enter a valid YouTube (youtube.com / youtu.be) or Instagram (instagram.com) link.',
      });
      return;
    }

    let oembedMeta = '';
    if (validated.platform === 'youtube') {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 5000);
        const oembedResp = await fetch(
          `https://www.youtube.com/oembed?url=${encodeURIComponent(validated.validUrl.toString())}&format=json`,
          { signal: controller.signal }
        );
        clearTimeout(timer);
        if (oembedResp.ok) {
          const meta = (await oembedResp.json()) as { title?: string; author_name?: string };
          if (meta.title) {
            oembedMeta = `Verified YouTube Video Title: "${meta.title}" by ${meta.author_name || 'Creator'}`;
          }
        }
      } catch {
        // Proceed cleanly via Search/URL grounding if oEmbed is unavailable
      }
    }

    let groundedFacts = '';
    let groundingSources: Array<{ title: string; uri: string }> = [];
    try {
      const searchResp = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Inspect this ${validated.platform} video link and summarize its topic, key moments, timestamps/chapters if known, and main takeaways: ${validated.validUrl.toString()}
${oembedMeta}
${contextHint?.trim() ? `Creator topic hint: ${contextHint.trim()}` : ''}`,
        config: {
          tools: [{ googleSearch: {} }, { urlContext: {} }],
        },
      });
      groundedFacts = (searchResp.text ?? '').trim();
      groundingSources = extractGroundingSources(searchResp);
    } catch {
      // Fall back cleanly to URL + oEmbed metadata
    }

    const structuredResp = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Analyze this ${validated.platform} video and extract ${count} viral short-form hook clips (${ratio} format), each targeting ${targetDuration} seconds (~${wordsPerClip} spoken words).
Source URL: ${validated.validUrl.toString()}
${oembedMeta}
${contextHint?.trim() ? `Creator focus/topic hint: ${contextHint.trim()}` : ''}
${groundedFacts ? `\nGrounded Video Context:\n${groundedFacts}` : ''}

Produce ${count} distinct viral hook clips with realistic startTime/endTime offsets (${targetDuration}s span each), hookType, reason, spoken narration ready for voiceover + captions, and ${segmentsPerClip} timed caption/visual segments per clip.`,
      config: {
        systemInstruction:
          'You are a viral short-form editor extracting the highest-retention hook segments from YouTube and Instagram videos into ready-to-caption 10-60 second clips.',
        responseMimeType: 'application/json',
        responseSchema,
      },
    });

    const parsedJson = JSON.parse((structuredResp.text ?? '{}').trim()) as {
      sourceTitle?: string;
      clips?: Array<Record<string, unknown>>;
    };

    res.json({
      sourceTitle: parsedJson.sourceTitle || oembedMeta || `${validated.platform} Viral Clips`,
      clips: Array.isArray(parsedJson.clips) ? parsedJson.clips.slice(0, count) : [],
      groundingSources,
    });
  } catch (err) {
    const parsed = parseGeminiError(err, 'gemini-4-hydrogen');
    res.status(parsed.status).json({
      error: parsed.message,
      code: parsed.code,
      isPaidModelError: parsed.isPaidModelError,
    });
  } finally {
    if (tempFilePath) {
      await fs.promises.unlink(tempFilePath).catch(() => {});
    }
    if (ai && uploadedFileName) {
      await ai.files.delete({ name: uploadedFileName }).catch(() => {});
    }
  }
});

// 10. Real-Time Live Voice Partner WebSocket Bridge (/ws/live)
function attachLiveWebSocket(server: http.Server) {
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    const pathname = request.url?.split('?')[0];
    if (pathname === '/ws/live') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    }
  });

  wss.on('connection', async (clientWs: WebSocket, req: http.IncomingMessage) => {
    let session: Awaited<ReturnType<GoogleGenAI['live']['connect']>> | null = null;
    let isClosed = false;

    const sendSafe = (payload: Record<string, unknown>) => {
      if (!isClosed && clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    try {
      const url = new URL(req.url || '/ws/live', 'http://localhost');
      const voiceParam = url.searchParams.get('voice') || 'Zephyr';
      const validVoices = ['Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr'];
      const voiceName = validVoices.includes(voiceParam) ? voiceParam : 'Zephyr';
      const creativeGoal = url.searchParams.get('goal') || '';

      const ai = getGeminiClient();
      session = await ai.live.connect({
        model: 'gemini-3.8-live',
        config: {
          responseModalities: [Modality.AUDIO],
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName },
            },
          },
          systemInstruction: `You are ClipForge Creative Director, an energetic, concise brainstorming partner helping creators shape short-form 9:16 and 16:9 video hooks, visual scenes, and narration scripts. Keep replies crisp, actionable, and conversational.${
            creativeGoal ? ` Current creator focus: ${creativeGoal}` : ''
          }`,
        },
        callbacks: {
          onopen: () => {
            sendSafe({ ready: true, voiceName });
          },
          onmessage: (message: LiveServerMessage) => {
            const content = message.serverContent;
            if (content?.inputTranscription?.text) {
              sendSafe({ inputTranscript: content.inputTranscription.text });
            }
            if (content?.outputTranscription?.text) {
              sendSafe({ outputTranscript: content.outputTranscription.text });
            }
            for (const part of content?.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                sendSafe({ audio: part.inlineData.data });
              }
            }
            if (content?.interrupted) {
              sendSafe({ interrupted: true });
            }
            if (content?.turnComplete) {
              sendSafe({ turnComplete: true });
            }
          },
          onerror: (err: unknown) => {
            const msg = err instanceof Error ? err.message : 'Live session error occurred.';
            sendSafe({ error: msg });
          },
          onclose: () => {
            sendSafe({ closed: true });
          },
        },
      });
    } catch (err) {
      const parsed = parseGeminiError(err, 'gemini-3.8-live');
      sendSafe({ error: parsed.message });
      clientWs.close();
      return;
    }

    clientWs.on('message', (raw) => {
      if (!session || isClosed) return;
      try {
        const msg = JSON.parse(raw.toString()) as {
          audio?: string;
          text?: string;
        };
        if (msg.audio) {
          session.sendRealtimeInput({
            audio: {
              data: msg.audio,
              mimeType: 'audio/pcm;rate=16000',
            },
          });
        } else if (msg.text) {
          session.sendRealtimeInput({
            text: msg.text,
          });
        }
      } catch {
        // Ignore malformed client frame
      }
    });

    clientWs.on('close', () => {
      isClosed = true;
      try {
        session?.close();
      } catch {
        // Ignore close errors
      }
    });
  });
}

async function startServer() {
  const httpServer = http.createServer(app);
  attachLiveWebSocket(httpServer);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`ClipForge Studio server listening on http://localhost:${PORT}`);
  });
}

startServer();
