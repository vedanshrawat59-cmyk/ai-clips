import { useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import {
  AnimationStyleId,
  AspectRatio,
  CaptionStyleConfig,
  ClipPlan,
  ClipProject,
  ExportState,
  GroundingSource,
  PipelineProgress,
  SavedClipSummary,
  UserProfileData,
  VisualEngine,
  VoiceName,
} from './types/clip';
import {
  ANIMATION_STYLES,
  DEFAULT_CAPTION_STYLE,
  SAMPLE_STAGE_PROJECT,
} from './utils/presets';
import {
  buildSynchronizedCues,
  generateSrtContent,
  measureAudioDuration,
  recomputeCueWords,
  recomputeCuesFromText,
} from './utils/captions';
import { exportClipToWebm } from './utils/webmExporter';
import { auth } from './lib/firebase';
import {
  deleteClipFromFirestore,
  fetchStudioPreferences,
  fetchUserProfile,
  saveClipToFirestore,
  saveStudioPreferences,
  saveUserProfile,
  subscribeUserClips,
} from './lib/clipStorage';
import {
  deleteClipMediaFromVault,
  loadClipMediaFromVault,
  saveClipMediaToVault,
} from './lib/mediaVault';
import { TopBar, WorkspaceTab } from './components/TopBar';
import { ComposerPanel } from './components/ComposerPanel';
import { VideoStage } from './components/VideoStage';
import { CaptionStylePanel } from './components/CaptionStylePanel';
import { LibraryView } from './components/LibraryView';
import { VisualsWorkspace } from './components/VisualsWorkspace';
import { AudioLiveWorkspace } from './components/AudioLiveWorkspace';
import { ScoutSearchWorkspace } from './components/ScoutSearchWorkspace';
import { ClippingWorkspace } from './components/ClippingWorkspace';
import { ProfileView } from './components/ProfileView';
import { AuthModal } from './components/AuthModal';

const LIBRARY_STORAGE_KEY = 'clipforge_saved_library_v1';
const LOCAL_PROFILE_STORAGE_KEY = 'clipforge_local_profile_v1';
const DEFAULT_PROMPT =
  'Explain why 76% of deep-sea creatures create their own bioluminescent light in the midnight zone.';

function readGuestProfile(): UserProfileData | null {
  try {
    const raw = localStorage.getItem(LOCAL_PROFILE_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as UserProfileData) : null;
  } catch {
    return null;
  }
}

function base64ToBlobUrl(base64: string, mimeType: string): string {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: mimeType });
  return URL.createObjectURL(blob);
}

export default function App() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('studio');
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);

  // Composer inputs
  const [prompt, setPrompt] = useState(DEFAULT_PROMPT);
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>('9:16');
  const [useSearchGrounding, setUseSearchGrounding] = useState(false);
  const [animationStyle, setAnimationStyle] = useState<AnimationStyleId>('surreal-scifi');
  const [visualEngine, setVisualEngine] = useState<VisualEngine>('motion');
  const [durationSeconds, setDurationSeconds] = useState<number>(10);
  const [voiceName, setVoiceName] = useState<VoiceName>('Kore');
  const [uploadedVideoUrl, setUploadedVideoUrl] = useState<string | null>(null);

  // Active project & caption style
  const [project, setProject] = useState<ClipProject>(SAMPLE_STAGE_PROJECT);
  const [isSamplePreview, setIsSamplePreview] = useState(true);
  const [captionStyle, setCaptionStyle] = useState<CaptionStyleConfig>(DEFAULT_CAPTION_STYLE);

  // Pipeline & export states
  const [pipeline, setPipeline] = useState<PipelineProgress>({
    step: 'idle',
    planDone: false,
    videoDone: false,
    voiceDone: false,
  });
  const [isRegeneratingVoice, setIsRegeneratingVoice] = useState(false);
  const [isEditingVideo, setIsEditingVideo] = useState(false);
  const [exportState, setExportState] = useState<ExportState>({
    status: 'idle',
    progress: 0,
  });

  // Firebase Auth, Profile & 18+ Age Gate state
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [userProfile, setUserProfile] = useState<UserProfileData | null>(() => readGuestProfile());
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [needsAgeOnboarding, setNeedsAgeOnboarding] = useState(false);
  const [isUnderageBlocked, setIsUnderageBlocked] = useState(false);

  // Saved library (localStorage fallback when signed out, Firestore when signed in & 18+ verified)
  const [localLibrary, setLocalLibrary] = useState<SavedClipSummary[]>(() => {
    try {
      const raw = localStorage.getItem(LIBRARY_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as SavedClipSummary[]) : [];
    } catch {
      return [];
    }
  });
  const [cloudLibrary, setCloudLibrary] = useState<SavedClipSummary[]>([]);
  const [prefsLoadedUid, setPrefsLoadedUid] = useState<string | null>(null);
  const [cloudLoadedUid, setCloudLoadedUid] = useState<string | null>(null);
  const pendingRestoreClipIdRef = useRef<string>('');
  const restoredForUidRef = useRef<string | null>(null);
  const skipNextAutoSaveRef = useRef(false);

  const isAdultProfileReady = Boolean(userProfile && userProfile.age !== null && userProfile.age >= 18);
  const savedLibrary = user && isAdultProfileReady ? cloudLibrary : localLibrary;

  const clippingCount = useMemo(
    () => savedLibrary.filter((c) => c.clipKind === 'clipping').length,
    [savedLibrary]
  );
  const animationCount = useMemo(
    () => savedLibrary.filter((c) => (c.clipKind || 'animation') === 'animation').length,
    [savedLibrary]
  );

  const resetStudioToGuestDefaults = () => {
    setPrompt(DEFAULT_PROMPT);
    setAspectRatio('9:16');
    setAnimationStyle('surreal-scifi');
    setVisualEngine('motion');
    setDurationSeconds(10);
    setVoiceName('Kore');
    setUploadedVideoUrl(null);
    setCaptionStyle(DEFAULT_CAPTION_STYLE);
    setProject(SAMPLE_STAGE_PROJECT);
    setIsSamplePreview(true);
  };

  useEffect(() => {
    const onQuota = () => setGmpQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuota);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(LIBRARY_STORAGE_KEY, JSON.stringify(localLibrary));
    } catch {
      // Ignore storage quota errors
    }
  }, [localLibrary]);

  useEffect(() => {
    let cancelled = false;
    const unsubscribeAuth = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        setCloudLibrary([]);
        setCloudLoadedUid(null);
        setPrefsLoadedUid(null);
        pendingRestoreClipIdRef.current = '';
        restoredForUidRef.current = null;

        try {
          const existing = await fetchUserProfile(nextUser);
          if (cancelled) return;
          if (existing && existing.age !== null && existing.age >= 18) {
            setUserProfile(existing);
            setNeedsAgeOnboarding(false);
            setIsAuthModalOpen(false);
            try {
              const prefs = await fetchStudioPreferences(nextUser.uid);
              if (cancelled) return;
              if (prefs) {
                skipNextAutoSaveRef.current = true;
                setAspectRatio(prefs.aspectRatio);
                setVoiceName(prefs.voiceName);
                setDurationSeconds(prefs.durationSeconds);
                setCaptionStyle(prefs.captionStyle);
                if (prefs.lastPrompt) {
                  setPrompt(prefs.lastPrompt);
                }
                pendingRestoreClipIdRef.current = prefs.lastActiveClipId || '';
              }
            } catch (prefErr) {
              console.error('Failed to fetch studio preferences:', prefErr);
            } finally {
              if (!cancelled) {
                setPrefsLoadedUid(nextUser.uid);
              }
            }
          } else {
            // Never leak guest profile into a fresh/unverified Firebase account
            setUserProfile(existing);
            setNeedsAgeOnboarding(true);
            setIsAuthModalOpen(true);
            setPrefsLoadedUid(nextUser.uid);
          }
        } catch (err) {
          console.error('Failed to fetch user profile:', err);
          if (!cancelled) {
            setUserProfile(null);
            setNeedsAgeOnboarding(true);
            setIsAuthModalOpen(true);
            setPrefsLoadedUid(nextUser.uid);
          }
        }
      } else {
        setCloudLibrary([]);
        setCloudLoadedUid(null);
        setPrefsLoadedUid(null);
        pendingRestoreClipIdRef.current = '';
        restoredForUidRef.current = null;
        setNeedsAgeOnboarding(false);
        setUserProfile(readGuestProfile());
        resetStudioToGuestDefaults();
      }
    });
    return () => {
      cancelled = true;
      unsubscribeAuth();
    };
  }, []);

  useEffect(() => {
    if (!user || !isAdultProfileReady) return;
    const uid = user.uid;
    const unsubscribeClips = subscribeUserClips(
      uid,
      (clips) => {
        setCloudLibrary(clips);
        setCloudLoadedUid(uid);
      },
      (err) => {
        setPipeline((prev) => ({
          ...prev,
          step: 'error',
          errorMessage: err.message,
        }));
      }
    );
    return () => unsubscribeClips();
  }, [user, isAdultProfileReady]);

  const hydrateProjectFromSummary = (item: SavedClipSummary, ownerKey: string) => {
    const ratio = item.aspectRatio === '16:9' ? '16:9' : '9:16';
    const restoredEngine = item.visualEngine || 'motion';
    skipNextAutoSaveRef.current = true;
    setPrompt(item.prompt);
    setAspectRatio(ratio);
    setAnimationStyle(item.animationStyle);
    setVisualEngine(restoredEngine);
    setDurationSeconds(item.durationSeconds);
    setVoiceName(item.voiceName);
    setCaptionStyle(item.captionStyle);
    setProject({
      id: item.id,
      clipKind: item.clipKind || 'animation',
      prompt: item.prompt,
      title: item.title,
      aspectRatio: ratio,
      animationStyle: item.animationStyle,
      visualEngine: restoredEngine,
      durationSeconds: item.durationSeconds,
      visualPrompt: item.visualPrompt || '',
      narrationScript: item.narrationScript,
      voiceName: item.voiceName,
      voiceStyle: item.voiceStyle || 'Expressive storyteller',
      segments: item.segments,
      captionCues: item.captionCues,
      videoDataUrl: null,
      backdropImageUrl: null,
      interactionId: null,
      audioDataUrl: null,
      audioDuration: item.audioDuration || item.durationSeconds,
      musicDataUrl: null,
      musicTitle: item.musicTitle || null,
      locationLabel: item.locationLabel || '',
      sourceUrl: item.sourceUrl || '',
      sourceStartSec: item.sourceStartSec || 0,
      sourceEndSec: item.sourceEndSec || 0,
      hookReason: item.hookReason || '',
      groundingSources: item.groundingSources || [],
      createdAt: item.createdAt,
    });
    setIsSamplePreview(false);

    void loadClipMediaFromVault(ownerKey, item.id).then((media) => {
      if (
        !media.audioDataUrl &&
        !media.videoDataUrl &&
        !media.backdropImageUrl &&
        !media.musicDataUrl
      ) {
        return;
      }
      skipNextAutoSaveRef.current = true;
      setProject((prev) => {
        if (prev.id !== item.id) return prev;
        if (media.videoDataUrl && restoredEngine === 'upload') {
          setUploadedVideoUrl(media.videoDataUrl);
        }
        return {
          ...prev,
          audioDataUrl: media.audioDataUrl ?? prev.audioDataUrl,
          videoDataUrl: media.videoDataUrl ?? prev.videoDataUrl,
          backdropImageUrl: media.backdropImageUrl ?? prev.backdropImageUrl,
          musicDataUrl: media.musicDataUrl ?? prev.musicDataUrl,
        };
      });
    });
  };

  // Automatically recover user's last active clip & media when they log back in
  useEffect(() => {
    if (!user || !isAdultProfileReady) return;
    if (prefsLoadedUid !== user.uid || cloudLoadedUid !== user.uid) return;
    if (restoredForUidRef.current === user.uid) return;

    restoredForUidRef.current = user.uid;
    if (!isSamplePreview || cloudLibrary.length === 0) return;

    const targetId = pendingRestoreClipIdRef.current;
    const targetClip =
      (targetId ? cloudLibrary.find((c) => c.id === targetId) : undefined) || cloudLibrary[0];
    if (targetClip) {
      hydrateProjectFromSummary(targetClip, user.uid);
    }
  }, [user, isAdultProfileReady, prefsLoadedUid, cloudLoadedUid, cloudLibrary, isSamplePreview]);

  // Debounced auto-save for studio preferences (caption font, voice, aspect ratio, prompt, active clip)
  useEffect(() => {
    if (!user || !isAdultProfileReady || prefsLoadedUid !== user.uid) return;
    const timer = window.setTimeout(() => {
      void saveStudioPreferences(user.uid, {
        aspectRatio,
        voiceName,
        durationSeconds,
        lastActiveClipId: isSamplePreview ? '' : project.id,
        lastPrompt: prompt.trim(),
        captionStyle,
      }).catch((err) => {
        console.error('Failed to persist studio preferences:', err);
      });
    }, 650);
    return () => window.clearTimeout(timer);
  }, [
    user,
    isAdultProfileReady,
    prefsLoadedUid,
    aspectRatio,
    voiceName,
    durationSeconds,
    captionStyle,
    prompt,
    project.id,
    isSamplePreview,
  ]);

  // Debounced auto-save for any live edits to the active non-sample clip (scripts, cues, styles, attachments)
  useEffect(() => {
    if (!user || !isAdultProfileReady || isSamplePreview) return;
    if (skipNextAutoSaveRef.current) {
      skipNextAutoSaveRef.current = false;
      return;
    }
    const timer = window.setTimeout(() => {
      void saveClipToFirestore(user.uid, project, captionStyle).catch((err) => {
        console.error('Failed to auto-save active clip edits:', err);
      });
      void saveClipMediaToVault(user.uid, project.id, {
        audioDataUrl: project.audioDataUrl,
        videoDataUrl: project.videoDataUrl,
        backdropImageUrl: project.backdropImageUrl,
        musicDataUrl: project.musicDataUrl,
      });
    }, 750);
    return () => window.clearTimeout(timer);
  }, [user, isAdultProfileReady, isSamplePreview, project, captionStyle]);

  const handleAspectRatioChange = (nextRatio: AspectRatio) => {
    setAspectRatio(nextRatio);
    setProject((prev) => ({
      ...prev,
      aspectRatio: nextRatio,
    }));
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setIsUnderageBlocked(false);
    setNeedsAgeOnboarding(false);
    setIsAuthModalOpen(false);
    setCloudLibrary([]);
    setCloudLoadedUid(null);
    setPrefsLoadedUid(null);
    restoredForUidRef.current = null;
    pendingRestoreClipIdRef.current = '';
    setUserProfile(readGuestProfile());
    resetStudioToGuestDefaults();
  };

  const handleSaveProfile = async (
    data: Omit<UserProfileData, 'uid' | 'createdAt' | 'updatedAt'>
  ) => {
    if (data.age === null || data.age < 18) {
      setIsUnderageBlocked(true);
      setIsAuthModalOpen(true);
      throw new Error('Under-18 individuals are not allowed to use ClipForge Studio.');
    }

    if (user) {
      const saved = await saveUserProfile(user, data);
      setUserProfile(saved);
      setNeedsAgeOnboarding(false);
      setIsUnderageBlocked(false);
      setIsAuthModalOpen(false);
      setPrefsLoadedUid(user.uid);

      // Migrate any clips created before signing in/creating the account into this user's Firestore + vault
      if (localLibrary.length > 0) {
        const guestClips = [...localLibrary];
        for (const item of guestClips) {
          try {
            await saveClipToFirestore(user.uid, item, item.captionStyle || captionStyle);
            const guestMedia = await loadClipMediaFromVault('guest', item.id);
            await saveClipMediaToVault(user.uid, item.id, guestMedia);
          } catch (err) {
            console.error('Failed to migrate guest clip to account:', err);
          }
        }
        setLocalLibrary([]);
      }

      if (!isSamplePreview) {
        try {
          await saveClipToFirestore(user.uid, project, captionStyle);
          await saveClipMediaToVault(user.uid, project.id, {
            audioDataUrl: project.audioDataUrl,
            videoDataUrl: project.videoDataUrl,
            backdropImageUrl: project.backdropImageUrl,
            musicDataUrl: project.musicDataUrl,
          });
        } catch (err) {
          console.error('Failed to save active clip on account creation:', err);
        }
      }
    } else {
      const localProf: UserProfileData = {
        uid: 'local-creator',
        ...data,
      };
      setUserProfile(localProf);
      setIsUnderageBlocked(false);
      try {
        localStorage.setItem(LOCAL_PROFILE_STORAGE_KEY, JSON.stringify(localProf));
      } catch {
        // Ignore storage error
      }
    }
  };

  const saveToLibrary = (clip: ClipProject, style: CaptionStyleConfig) => {
    const ownerKey = user && isAdultProfileReady ? user.uid : 'guest';
    void saveClipMediaToVault(ownerKey, clip.id, {
      audioDataUrl: clip.audioDataUrl,
      videoDataUrl: clip.videoDataUrl,
      backdropImageUrl: clip.backdropImageUrl,
      musicDataUrl: clip.musicDataUrl,
    });

    if (user && isAdultProfileReady) {
      void saveClipToFirestore(user.uid, clip, style).catch((err) => {
        setPipeline((prev) => ({
          ...prev,
          step: 'error',
          errorMessage: err instanceof Error ? err.message : 'Failed to save clip to Firestore.',
        }));
      });
    } else {
      const summary: SavedClipSummary = {
        id: clip.id,
        clipKind: clip.clipKind || 'animation',
        title: clip.title,
        prompt: clip.prompt,
        aspectRatio: clip.aspectRatio,
        animationStyle: clip.animationStyle,
        visualEngine: clip.visualEngine,
        durationSeconds: clip.durationSeconds,
        audioDuration: clip.audioDuration,
        voiceName: clip.voiceName,
        voiceStyle: clip.voiceStyle,
        visualPrompt: clip.visualPrompt,
        narrationScript: clip.narrationScript,
        segments: clip.segments,
        captionCues: clip.captionCues,
        captionStyle: style,
        locationLabel: clip.locationLabel,
        musicTitle: clip.musicTitle || '',
        sourceUrl: clip.sourceUrl || '',
        sourceStartSec: clip.sourceStartSec || 0,
        sourceEndSec: clip.sourceEndSec || 0,
        hookReason: clip.hookReason || '',
        groundingSources: clip.groundingSources || [],
        createdAt: clip.createdAt,
      };
      setLocalLibrary((prev) => [summary, ...prev.filter((i) => i.id !== clip.id)]);
    }
  };

  const handleUploadVideoFile = (file: File) => {
    const objectUrl = URL.createObjectURL(file);
    setUploadedVideoUrl(objectUrl);
    setVisualEngine('upload');
    setProject((prev) => ({
      ...prev,
      visualEngine: 'upload',
      videoDataUrl: objectUrl,
      sourceStartSec: 0,
      sourceEndSec: 0,
      interactionId: null,
    }));
  };

  const handleGenerateAll = async () => {
    if (!prompt.trim()) return;

    setPipeline({
      step: 'planning',
      planDone: false,
      videoDone: false,
      voiceDone: false,
    });

    try {
      const styleMeta = ANIMATION_STYLES.find((s) => s.id === animationStyle);

      // Step 1: Plan script, visual direction, motion choreography, and situational acting style
      const planResp = await fetch('/api/clip/plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: prompt.trim(),
          animationStyle: styleMeta?.promptHint || animationStyle,
          durationSeconds,
          aspectRatio,
          useSearchGrounding,
        }),
      });
      const planData = (await planResp.json()) as {
        plan?: ClipPlan;
        groundingSources?: GroundingSource[];
        error?: string;
        isPaidModelError?: boolean;
      };

      if (!planResp.ok || !planData.plan) {
        setPipeline({
          step: 'error',
          planDone: false,
          videoDone: false,
          voiceDone: false,
          errorMessage: planData.error || 'Failed to generate clip script and plan.',
          isPaidModelError: planData.isPaidModelError,
        });
        return;
      }

      const plan = planData.plan;
      const fullNarration = plan.segments.map((s) => s.narration.trim()).join(' ');
      const hasStaticVisual =
        visualEngine === 'motion' ||
        ((visualEngine === 'image' || visualEngine === '3d-capture') &&
          Boolean(project.backdropImageUrl)) ||
        (visualEngine === 'upload' && Boolean(uploadedVideoUrl));

      setPipeline({
        step: 'generating-media',
        planDone: true,
        videoDone: hasStaticVisual,
        voiceDone: false,
      });

      // Step 2: Generate Expressive Voiceover + (if Omni selected) Animated Video
      const voicePromise = fetch('/api/clip/voice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: fullNarration,
          voiceName,
          voiceStyle: plan.voiceStyle,
          situationPrompt: prompt.trim(),
        }),
      }).then(async (r) => {
        const d = (await r.json()) as {
          audioBase64?: string;
          mimeType?: string;
          error?: string;
          isPaidModelError?: boolean;
        };
        if (!r.ok || !d.audioBase64) {
          throw Object.assign(new Error(d.error || 'Failed to synthesize voiceover.'), {
            isPaidModelError: d.isPaidModelError,
          });
        }
        return d;
      });

      const videoPromise =
        visualEngine === 'omni'
          ? fetch('/api/clip/video', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                visualPrompt: `${plan.visualPrompt}. ${styleMeta?.promptHint || ''}. ${aspectRatio} animated video, no text or subtitles.`,
                durationSeconds: Math.min(15, durationSeconds),
                aspectRatio,
              }),
            }).then(async (r) => {
              const d = (await r.json()) as {
                videoBase64?: string;
                mimeType?: string;
                interactionId?: string | null;
                error?: string;
                isPaidModelError?: boolean;
              };
              if (!r.ok || !d.videoBase64) {
                throw Object.assign(
                  new Error(d.error || 'Failed to generate video with Gemini Omni.'),
                  { isPaidModelError: d.isPaidModelError }
                );
              }
              return d;
            })
          : Promise.resolve(null);

      const [voiceResult, videoResult] = await Promise.all([voicePromise, videoPromise]);

      setPipeline({
        step: 'syncing-captions',
        planDone: true,
        videoDone: true,
        voiceDone: true,
      });

      const audioUrl = base64ToBlobUrl(
        voiceResult.audioBase64!,
        voiceResult.mimeType || 'audio/wav'
      );
      const measuredDuration = await measureAudioDuration(audioUrl);
      const effectiveDuration = Math.max(2, measuredDuration || durationSeconds);

      let finalVideoUrl: string | null = null;
      let interactionId: string | null = null;

      if (visualEngine === 'omni' && videoResult?.videoBase64) {
        finalVideoUrl = base64ToBlobUrl(
          videoResult.videoBase64,
          videoResult.mimeType || 'video/mp4'
        );
        interactionId = videoResult.interactionId ?? null;
      } else if (visualEngine === 'upload' && uploadedVideoUrl) {
        finalVideoUrl = uploadedVideoUrl;
      }

      const syncedCues = buildSynchronizedCues(plan.segments, effectiveDuration);

      const newClip: ClipProject = {
        id: `clip-${Date.now()}`,
        clipKind: 'animation',
        prompt: prompt.trim(),
        title: plan.title,
        aspectRatio,
        animationStyle,
        visualEngine,
        durationSeconds,
        visualPrompt: plan.visualPrompt,
        narrationScript: fullNarration,
        voiceName,
        voiceStyle: plan.voiceStyle,
        segments: plan.segments,
        captionCues: syncedCues,
        videoDataUrl: finalVideoUrl,
        backdropImageUrl:
          visualEngine === 'image' || visualEngine === '3d-capture'
            ? project.backdropImageUrl
            : null,
        interactionId,
        audioDataUrl: audioUrl,
        audioDuration: effectiveDuration,
        musicDataUrl: project.musicDataUrl,
        musicTitle: project.musicTitle,
        locationLabel: project.locationLabel,
        sourceUrl: '',
        sourceStartSec: 0,
        sourceEndSec: 0,
        hookReason: '',
        groundingSources:
          planData.groundingSources && planData.groundingSources.length > 0
            ? planData.groundingSources
            : project.groundingSources,
        createdAt: new Date().toISOString(),
      };

      setProject(newClip);
      setIsSamplePreview(false);
      saveToLibrary(newClip, captionStyle);

      setPipeline({
        step: 'ready',
        planDone: true,
        videoDone: true,
        voiceDone: true,
      });
    } catch (err) {
      const e = err as { message?: string; isPaidModelError?: boolean };
      setPipeline((prev) => ({
        ...prev,
        step: 'error',
        errorMessage: e.message || 'An unexpected error occurred during generation.',
        isPaidModelError: Boolean(e.isPaidModelError),
      }));
    }
  };

  const handleScriptChange = (newScript: string) => {
    const duration = project.audioDuration || project.durationSeconds;
    const updatedCues = recomputeCuesFromText(newScript, duration);
    setProject((prev) => ({
      ...prev,
      narrationScript: newScript,
      captionCues: updatedCues,
    }));
  };

  const handleUpdateCueText = (cueId: string, newText: string) => {
    setProject((prev) => {
      const nextCues = prev.captionCues.map((c) =>
        c.id === cueId ? recomputeCueWords({ ...c, text: newText }) : c
      );
      return {
        ...prev,
        captionCues: nextCues,
        narrationScript: nextCues.map((c) => c.text.trim()).join(' '),
      };
    });
  };

  const handleRegenerateVoice = async () => {
    if (!project.narrationScript.trim()) return;
    setIsRegeneratingVoice(true);
    try {
      const resp = await fetch('/api/clip/voice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: project.narrationScript,
          voiceName,
          voiceStyle: project.voiceStyle,
          situationPrompt: project.prompt || prompt,
        }),
      });
      const data = (await resp.json()) as {
        audioBase64?: string;
        mimeType?: string;
        error?: string;
      };
      if (!resp.ok || !data.audioBase64) {
        throw new Error(data.error || 'Voiceover regeneration failed.');
      }
      const audioUrl = base64ToBlobUrl(data.audioBase64, data.mimeType || 'audio/wav');
      const measuredDuration = await measureAudioDuration(audioUrl);
      const nextCues = recomputeCuesFromText(project.narrationScript, measuredDuration);

      const updated: ClipProject = {
        ...project,
        voiceName,
        audioDataUrl: audioUrl,
        audioDuration: measuredDuration,
        captionCues: nextCues,
      };
      setProject(updated);
      setIsSamplePreview(false);
      saveToLibrary(updated, captionStyle);
    } catch (err) {
      setPipeline((prev) => ({
        ...prev,
        step: 'error',
        errorMessage: err instanceof Error ? err.message : 'Failed to regenerate voiceover.',
      }));
    } finally {
      setIsRegeneratingVoice(false);
    }
  };

  const handleOmniFollowUpEdit = async (instruction: string) => {
    if (!project.interactionId || !instruction.trim()) return;
    setIsEditingVideo(true);
    try {
      const resp = await fetch('/api/clip/video/edit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          previousInteractionId: project.interactionId,
          instruction: instruction.trim(),
          durationSeconds: Math.min(15, project.durationSeconds),
          aspectRatio: project.aspectRatio,
        }),
      });
      const data = (await resp.json()) as {
        videoBase64?: string;
        mimeType?: string;
        interactionId?: string | null;
        error?: string;
      };
      if (!resp.ok || !data.videoBase64) {
        throw new Error(data.error || 'Failed to update video.');
      }
      const videoUrl = base64ToBlobUrl(data.videoBase64, data.mimeType || 'video/mp4');
      setProject((prev) => ({
        ...prev,
        videoDataUrl: videoUrl,
        interactionId: data.interactionId ?? prev.interactionId,
      }));
    } catch (err) {
      setPipeline((prev) => ({
        ...prev,
        step: 'error',
        errorMessage: err instanceof Error ? err.message : 'Failed to edit video.',
      }));
    } finally {
      setIsEditingVideo(false);
    }
  };

  const saveBlobToGalleryOrDownload = async (
    blob: Blob,
    filename: string,
    title: string
  ): Promise<'shared' | 'downloaded'> => {
    const file = new File([blob], filename, { type: blob.type || 'video/webm' });
    const nav = navigator as Navigator & {
      canShare?: (data?: ShareData) => boolean;
      share?: (data?: ShareData) => Promise<void>;
    };
    if (typeof nav.canShare === 'function' && typeof nav.share === 'function') {
      try {
        if (nav.canShare({ files: [file] })) {
          await nav.share({
            files: [file],
            title,
          });
          return 'shared';
        }
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          return 'shared';
        }
      }
    }

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    return 'downloaded';
  };

  const handleExportWebm = async (shareToGallery = false) => {
    setExportState({ status: 'rendering', progress: 0 });
    try {
      const blob = await exportClipToWebm({
        duration: project.audioDuration || project.durationSeconds,
        aspectRatio: project.aspectRatio,
        videoUrl: project.videoDataUrl,
        backdropImageUrl: project.backdropImageUrl,
        audioUrl: project.audioDataUrl,
        musicUrl: project.musicDataUrl,
        segments: project.segments,
        cues: project.captionCues,
        styleConfig: captionStyle,
        visualEngine: project.visualEngine,
        sourceStartSec: project.sourceStartSec,
        sourceEndSec: project.sourceEndSec,
        onProgress: (pct) => {
          setExportState({ status: 'rendering', progress: pct });
        },
      });

      const slug = project.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'clipforge';
      const filename = `${slug}-${project.aspectRatio.replace(':', 'x')}.webm`;

      let outcome: 'shared' | 'downloaded' = 'downloaded';
      if (shareToGallery) {
        outcome = await saveBlobToGalleryOrDownload(blob, filename, project.title);
      } else {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
      }

      setExportState({
        status: 'complete',
        progress: 100,
        notice: shareToGallery
          ? outcome === 'shared'
            ? 'Share sheet opened—tap Save Video to add to your gallery.'
            : `Saved ${filename} to your Downloads / Gallery folder.`
          : `Downloaded ${filename}`,
      });
      setTimeout(() => {
        setExportState({ status: 'idle', progress: 0 });
      }, 3500);
    } catch (err) {
      setExportState({
        status: 'error',
        progress: 0,
        errorMessage: err instanceof Error ? err.message : 'Failed to render WebM export.',
      });
    }
  };

  const handleDownloadSrt = () => {
    const srt = generateSrtContent(project.captionCues);
    const blob = new Blob([srt], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const slug = project.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'captions';
    const a = document.createElement('a');
    a.href = url;
    a.download = `${slug}.srt`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  const handleDownloadWav = () => {
    if (!project.audioDataUrl) return;
    const slug = project.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'voiceover';
    const a = document.createElement('a');
    a.href = project.audioDataUrl;
    a.download = `${slug}-voiceover.wav`;
    a.click();
  };

  const handleLoadFromLibrary = (item: SavedClipSummary) => {
    const ownerKey = user && isAdultProfileReady ? user.uid : 'guest';
    hydrateProjectFromSummary(item, ownerKey);
    setActiveTab('studio');
  };

  const profileLabel = userProfile?.displayName || user?.displayName || user?.email || user?.phoneNumber || null;

  return (
    <div className="min-h-screen lg:h-screen flex flex-col bg-[#0B0D11] text-[#F4F5F7]">
      {gmpQuotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onExportWebm={() => void handleExportWebm(false)}
        isExporting={exportState.status === 'rendering'}
        exportProgress={exportState.progress}
        hasActiveClip={project.captionCues.length > 0}
        savedCount={savedLibrary.length}
        profileLabel={profileLabel}
        onOpenAuthModal={() => setIsAuthModalOpen(true)}
      />

      {activeTab === 'library' ? (
        <LibraryView
          items={savedLibrary}
          onLoadClip={handleLoadFromLibrary}
          onDeleteClip={(id) => {
            const ownerKey = user && isAdultProfileReady ? user.uid : 'guest';
            void deleteClipMediaFromVault(ownerKey, id);
            setLocalLibrary((prev) => prev.filter((item) => item.id !== id));
            if (user && isAdultProfileReady) {
              void deleteClipFromFirestore(user.uid, id);
            }
            // Prevent debounced auto-save from recreating the deleted active project
            if (project.id === id) {
              setProject(SAMPLE_STAGE_PROJECT);
              setIsSamplePreview(true);
            }
          }}
          userLabel={profileLabel}
          authReady={authReady}
          onSignIn={() => setIsAuthModalOpen(true)}
          onSignOut={handleSignOut}
        />
      ) : activeTab === 'clipper' ? (
        <ClippingWorkspace
          aspectRatio={aspectRatio}
          onAspectRatioChange={handleAspectRatioChange}
          voiceName={voiceName}
          captionStyle={captionStyle}
          onOpenClipInStudio={(clip) => {
            setProject(clip);
            setAspectRatio(clip.aspectRatio);
            setDurationSeconds(clip.durationSeconds);
            setIsSamplePreview(false);
            saveToLibrary(clip, captionStyle);
            setActiveTab('studio');
          }}
          onSaveClipsToHistory={(clips) => {
            for (const c of clips) {
              saveToLibrary(c, captionStyle);
            }
          }}
          onSaveBlobToGallery={saveBlobToGalleryOrDownload}
        />
      ) : activeTab === 'profile' ? (
        <ProfileView
          user={user}
          profile={userProfile}
          clippingCount={clippingCount}
          animationCount={animationCount}
          onSaveProfile={handleSaveProfile}
          onOpenAuthModal={() => setIsAuthModalOpen(true)}
          onSignOut={handleSignOut}
          onMarkUnderage={() => {
            setIsUnderageBlocked(true);
            setIsAuthModalOpen(true);
          }}
        />
      ) : activeTab === 'visuals' ? (
        <VisualsWorkspace
          aspectRatio={aspectRatio}
          onAspectRatioChange={handleAspectRatioChange}
          onSendImageToClip={(dataUrl, titleHint, ratio) => {
            const is3d = titleHint.endsWith('3D');
            const nextEngine: VisualEngine = is3d ? '3d-capture' : 'image';
            setAspectRatio(ratio);
            setVisualEngine(nextEngine);
            setProject((prev) => {
              const nextId = isSamplePreview ? `clip-${Date.now()}` : prev.id;
              return {
                ...prev,
                id: nextId,
                clipKind: prev.clipKind || 'animation',
                aspectRatio: ratio,
                visualEngine: nextEngine,
                backdropImageUrl: dataUrl,
                videoDataUrl: null,
                title: titleHint || prev.title,
                createdAt: isSamplePreview ? new Date().toISOString() : prev.createdAt,
              };
            });
            setIsSamplePreview(false);
            setActiveTab('studio');
          }}
          onSendVideoToClip={(videoUrl, interactionId, promptHint, ratio) => {
            setAspectRatio(ratio);
            setVisualEngine('omni');
            if (promptHint) setPrompt(promptHint);
            setProject((prev) => {
              const nextId = isSamplePreview ? `clip-${Date.now()}` : prev.id;
              return {
                ...prev,
                id: nextId,
                clipKind: prev.clipKind || 'animation',
                prompt: promptHint || prev.prompt,
                aspectRatio: ratio,
                visualEngine: 'omni',
                videoDataUrl: videoUrl,
                backdropImageUrl: null,
                interactionId,
                createdAt: isSamplePreview ? new Date().toISOString() : prev.createdAt,
              };
            });
            setIsSamplePreview(false);
            setActiveTab('studio');
          }}
        />
      ) : activeTab === 'audio' ? (
        <AudioLiveWorkspace
          onAttachMusicToClip={(musicUrl, title) => {
            setProject((prev) => ({
              ...prev,
              id: isSamplePreview ? `clip-${Date.now()}` : prev.id,
              musicDataUrl: musicUrl,
              musicTitle: title,
              createdAt: isSamplePreview ? new Date().toISOString() : prev.createdAt,
            }));
            setIsSamplePreview(false);
          }}
          onSendTranscriptToClip={(text, target) => {
            if (target === 'prompt') {
              setPrompt(text);
            } else {
              handleScriptChange(text);
            }
            setActiveTab('studio');
          }}
        />
      ) : activeTab === 'scout' ? (
        <ScoutSearchWorkspace
          aspectRatio={aspectRatio}
          durationSeconds={durationSeconds}
          onSendResearchToClip={({ topicPrompt, scriptDraft, locationLabel, sources }) => {
            setPrompt(topicPrompt);
            setUseSearchGrounding(true);
            setProject((prev) => {
              const duration = prev.audioDuration || prev.durationSeconds;
              const nextCues = scriptDraft
                ? recomputeCuesFromText(scriptDraft, duration)
                : prev.captionCues;
              return {
                ...prev,
                id: isSamplePreview ? `clip-${Date.now()}` : prev.id,
                prompt: topicPrompt || prev.prompt,
                title: locationLabel ? `${locationLabel} Story` : prev.title,
                narrationScript: scriptDraft || prev.narrationScript,
                captionCues: nextCues,
                locationLabel: locationLabel.slice(0, 160),
                groundingSources: sources,
                createdAt: isSamplePreview ? new Date().toISOString() : prev.createdAt,
              };
            });
            setIsSamplePreview(false);
            setActiveTab('studio');
          }}
        />
      ) : (
        <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-y-auto lg:overflow-hidden">
          <ComposerPanel
            prompt={prompt}
            onPromptChange={setPrompt}
            aspectRatio={aspectRatio}
            onAspectRatioChange={handleAspectRatioChange}
            useSearchGrounding={useSearchGrounding}
            onSearchGroundingChange={setUseSearchGrounding}
            animationStyle={animationStyle}
            onAnimationStyleChange={setAnimationStyle}
            visualEngine={visualEngine}
            onVisualEngineChange={setVisualEngine}
            durationSeconds={durationSeconds}
            onDurationChange={setDurationSeconds}
            voiceName={voiceName}
            onVoiceNameChange={setVoiceName}
            pipeline={pipeline}
            onGenerateAll={handleGenerateAll}
            project={project}
            isSamplePreview={isSamplePreview}
            onScriptChange={handleScriptChange}
            onRegenerateVoice={handleRegenerateVoice}
            isRegeneratingVoice={isRegeneratingVoice}
            onUpdateCueText={handleUpdateCueText}
            onUploadVideoFile={handleUploadVideoFile}
            onOmniFollowUpEdit={handleOmniFollowUpEdit}
            isEditingVideo={isEditingVideo}
            onClearBackdrop={() => {
              setVisualEngine('motion');
              setProject((prev) => ({
                ...prev,
                visualEngine: 'motion',
                backdropImageUrl: null,
              }));
            }}
            onClearMusic={() => {
              setProject((prev) => ({
                ...prev,
                musicDataUrl: null,
                musicTitle: null,
              }));
            }}
            onClearLocation={() => {
              setProject((prev) => ({
                ...prev,
                locationLabel: '',
              }));
            }}
            userEmail={profileLabel}
            authReady={authReady}
            onSignIn={() => setIsAuthModalOpen(true)}
            onSignOut={handleSignOut}
          />

          <VideoStage
            project={project}
            captionStyle={captionStyle}
            isSamplePreview={isSamplePreview}
          />

          <CaptionStylePanel
            captionStyle={captionStyle}
            onChangeStyle={setCaptionStyle}
            project={project}
            exportState={exportState}
            onExportWebm={() => void handleExportWebm(false)}
            onSaveToGallery={() => void handleExportWebm(true)}
            onDownloadSrt={handleDownloadSrt}
            onDownloadWav={handleDownloadWav}
          />
        </div>
      )}

      <AuthModal
        isOpen={isAuthModalOpen || isUnderageBlocked || (Boolean(user) && needsAgeOnboarding)}
        canDismiss={!isUnderageBlocked && !(Boolean(user) && needsAgeOnboarding)}
        signedInUser={user}
        existingProfile={userProfile}
        isUnderageBlocked={isUnderageBlocked}
        onClose={() => setIsAuthModalOpen(false)}
        onCompleteOnboarding={handleSaveProfile}
        onMarkUnderage={() => setIsUnderageBlocked(true)}
        onSignOut={handleSignOut}
      />
    </div>
  );
}
