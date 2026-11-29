import 'dotenv/config';
import express, { Request, Response } from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';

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
    statusFromErr === 400 && rawMessage.toLowerCase().includes('api key')
  ) {
    return {
      status: 403,
      code: 'PERMISSION_DENIED',
      message: `API key rejected or lacks permission for ${modelName}. Check your key in Settings > Secrets.`,
      isPaidModelError: modelName === 'gemini-omni-1.2-flash',
    };
  }

  if (statusFromErr === 429 || rawMessage.includes('RESOURCE_EXHAUSTED')) {
    const isOmni = modelName === 'gemini-omni-1.2-flash';
    return {
      status: 429,
      code: 'RESOURCE_EXHAUSTED',
      message: isOmni
        ? 'Gemini Omni (gemini-omni-1.2-flash) requires a billing-enabled API key or has reached quota. Select a paid key in Settings > Secrets, or switch Visual Engine to AI Motion Graphics.'
        : 'Rate limit or quota reached for Gemini API. Check your quota in Settings > Secrets.',
      isPaidModelError: isOmni,
    };
  }

  if (statusFromErr === 404 || rawMessage.includes('NOT_FOUND')) {
    return {
      status: 404,
      code: 'NOT_FOUND',
      message: `Model ${modelName} was not found or is unavailable on this key.`,
      isPaidModelError: modelName === 'gemini-omni-1.2-flash',
    };
  }

  return {
    status: statusFromErr >= 400 && statusFromErr < 600 ? statusFromErr : 500,
    code: String(errObj?.code ?? 'GEMINI_ERROR'),
    message: rawMessage || 'Unexpected error communicating with Gemini API.',
    isPaidModelError: false,
  };
}

// 1. Plan Script, Visual Prompt & Motion Choreography
app.post('/api/clip/plan', async (req: Request, res: Response) => {
  try {
    const { prompt, animationStyle, durationSeconds } = req.body as {
      prompt?: string;
      animationStyle?: string;
      durationSeconds?: number;
    };

    if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
      res.status(400).json({ error: 'Prompt is required.' });
      return;
    }

    const duration = [6, 10, 15].includes(Number(durationSeconds))
      ? Number(durationSeconds)
      : 10;

    // Target ~2.3 words/sec so narration fits comfortably inside the clip duration
    const targetWords = Math.round(duration * 2.3);
    const segmentCount = duration === 6 ? 3 : duration === 10 ? 4 : 5;

    const ai = getGeminiClient();
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `User topic/prompt: "${prompt.trim()}"
Target visual animation style: "${animationStyle || 'Cinematic 3D Animation'}"
Target clip duration: ${duration} seconds
Target spoken word count across the entire narration: ~${targetWords} words (strictly concise so it finishes within ${duration} seconds at natural speaking pace).
Break the narration into ${segmentCount} sequential beats.`,
      config: {
        systemInstruction: `You are an award-winning vertical short-form video director and scriptwriter.
Given a user prompt, produce:
1. A punchy 3-6 word clip title.
2. A vivid, cohesive visual animation prompt tailored for vertical 9:16 video generation (describe subject, kinetic motion, camera sweep, lighting, and texture matching the requested animation style; explicitly instruct ZERO on-screen text, letters, or watermarks in the video frames).
3. A brief voice delivery style direction for TTS (e.g. "Warm, captivating storyteller with brisk pacing").
4. ${segmentCount} sequential scene segments that together form a complete narrative hook, insight, and payoff within the target duration.
Each segment must include a short spoken narration line (roughly 4-7 words per beat) and scene choreography parameters (3 cohesive hex colors: deep bgStart, rich bgEnd, bright accent; motionType from ['orbit','pulse-grid','aurora-wave','geometric-drift','kinetic-rays','horizon-glide']; a 1-2 word visual motif label; intensity 1-10).`,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING, description: 'Short 3-6 word title for the clip.' },
            visualPrompt: {
              type: Type.STRING,
              description:
                'Detailed 9:16 animated video prompt for Veo/Omni with motion, lighting, and no text on screen.',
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
    res.json({ plan });
  } catch (err) {
    const parsed = parseGeminiError(err, 'gemini-4-hydrogen');
    res.status(parsed.status).json({
      error: parsed.message,
      code: parsed.code,
      isPaidModelError: parsed.isPaidModelError,
    });
  }
});

// 2. Generate AI Voiceover (TTS WAV)
app.post('/api/clip/voice', async (req: Request, res: Response) => {
  try {
    const { text, voiceName, voiceStyle } = req.body as {
      text?: string;
      voiceName?: string;
      voiceStyle?: string;
    };

    if (!text || typeof text !== 'string' || !text.trim()) {
      res.status(400).json({ error: 'Narration text is required for voiceover generation.' });
      return;
    }

    const validVoices = ['Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr'];
    const selectedVoice = voiceName && validVoices.includes(voiceName) ? voiceName : 'Kore';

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
                style: voiceStyle?.trim() || 'Clear, engaging short-form narrator',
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

// 3. Generate Animated 9:16 Video with Gemini Omni / Veo (gemini-omni-1.2-flash)
app.post('/api/clip/video', async (req: Request, res: Response) => {
  try {
    const { visualPrompt, durationSeconds } = req.body as {
      visualPrompt?: string;
      durationSeconds?: number;
    };

    if (!visualPrompt || typeof visualPrompt !== 'string' || !visualPrompt.trim()) {
      res.status(400).json({ error: 'Visual prompt is required for video generation.' });
      return;
    }

    const duration = Math.min(15, Math.max(3, Math.round(Number(durationSeconds) || 10)));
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
          aspect_ratio: '9:16',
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

// 4. Multi-turn Edit / Extend existing Gemini Omni Video
app.post('/api/clip/video/edit', async (req: Request, res: Response) => {
  try {
    const { previousInteractionId, instruction, durationSeconds } = req.body as {
      previousInteractionId?: string;
      instruction?: string;
      durationSeconds?: number;
    };

    if (!previousInteractionId || !instruction?.trim()) {
      res.status(400).json({ error: 'Previous interaction ID and edit instruction are required.' });
      return;
    }

    const duration = Math.min(15, Math.max(3, Math.round(Number(durationSeconds) || 10)));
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
          aspect_ratio: '9:16',
          duration: `${duration}s`,
          resolution: '720p',
        },
      },
      { timeout: 300000 }
    );

    const videoPart = interaction.output_video;
    if (!videoPart?.data) {
      res.status(502).json({ error: 'Gemini Omni returned no edited video output.' });
      return;
    }

    res.json({
      videoBase64: videoPart.data,
      mimeType: videoPart.mime_type || 'video/mp4',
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

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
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

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ClipForge Studio server listening on http://localhost:${PORT}`);
  });
}

startServer();
