import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  AspectRatio,
  CaptionFontFamily,
  CaptionStyleConfig,
  ClipKind,
  ClipProject,
  GroundingSource,
  SavedClipSummary,
  UserGender,
  UserProfileData,
  VisualEngine,
  VoiceName,
} from '../types/clip';
import { db, handleFirestoreError, OperationType } from './firebase';

const VALID_FONTS: CaptionFontFamily[] = [
  'Plus Jakarta Sans',
  'DM Sans',
  'JetBrains Mono',
  'Bebas Neue',
  'Oswald',
  'Anton',
  'Montserrat',
  'Playfair Display',
  'Bangers',
  'Poppins',
  'Righteous',
  'Syne',
];

const VALID_VOICES: VoiceName[] = [
  'Puck',
  'Charon',
  'Fenrir',
  'Orus',
  'Enceladus',
  'Iapetus',
  'Umbriel',
  'Algieba',
  'Algenib',
  'Achird',
  'Kore',
  'Zephyr',
  'Aoede',
  'Leda',
  'Despina',
];

export interface StudioPreferencesData {
  aspectRatio: AspectRatio;
  voiceName: VoiceName;
  durationSeconds: number;
  lastActiveClipId: string;
  lastPrompt: string;
  captionStyle: CaptionStyleConfig;
}

export function sanitizeClipId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 128);
  return cleaned || `clip-${Date.now()}`;
}

export async function fetchUserProfile(user: User): Promise<UserProfileData | null> {
  const path = `users/${user.uid}`;
  const userRef = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(userRef);
    if (!snap.exists()) return null;
    const data = snap.data();
    const rawAge = typeof data.age === 'number' ? data.age : null;
    const validGenders: UserGender[] = ['', 'male', 'female', 'non-binary', 'prefer-not-to-say'];
    const gender: UserGender = validGenders.includes(data.gender) ? data.gender : '';

    return {
      uid: user.uid,
      displayName: String(data.displayName || user.displayName || '').slice(0, 120),
      email: String(data.email || user.email || '').slice(0, 200),
      phoneNumber: String(data.phoneNumber || user.phoneNumber || '').slice(0, 30),
      gender,
      age: rawAge,
      bio: String(data.bio || '').slice(0, 500),
      work: String(data.work || '').slice(0, 120),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveUserProfile(
  user: User,
  profile: Omit<UserProfileData, 'uid' | 'createdAt' | 'updatedAt'>
): Promise<UserProfileData> {
  const ageNum = Number(profile.age);
  if (!Number.isFinite(ageNum) || ageNum < 18 || ageNum > 120) {
    throw new Error('You must be at least 18 years old to use ClipForge Studio.');
  }

  const path = `users/${user.uid}`;
  const userRef = doc(db, 'users', user.uid);
  const safeDisplayName =
    (profile.displayName || user.displayName || user.email || user.phoneNumber || 'Creator')
      .trim()
      .slice(0, 120) || 'Creator';
  const safeEmail = (profile.email || user.email || '').trim().slice(0, 200);
  const safePhone = (profile.phoneNumber || user.phoneNumber || '').trim().slice(0, 30);
  const safeBio = (profile.bio || '').trim().slice(0, 500);
  const safeWork = (profile.work || '').trim().slice(0, 120);

  try {
    const snap = await getDoc(userRef);
    if (!snap.exists()) {
      await setDoc(userRef, {
        uid: user.uid,
        displayName: safeDisplayName,
        email: safeEmail,
        phoneNumber: safePhone,
        gender: profile.gender || '',
        age: Math.floor(ageNum),
        bio: safeBio,
        work: safeWork,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(userRef, {
        displayName: safeDisplayName,
        email: safeEmail,
        phoneNumber: safePhone,
        gender: profile.gender || '',
        age: Math.floor(ageNum),
        bio: safeBio,
        work: safeWork,
        updatedAt: serverTimestamp(),
      });
    }

    return {
      uid: user.uid,
      displayName: safeDisplayName,
      email: safeEmail,
      phoneNumber: safePhone,
      gender: profile.gender || '',
      age: Math.floor(ageNum),
      bio: safeBio,
      work: safeWork,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchStudioPreferences(uid: string): Promise<StudioPreferencesData | null> {
  const path = `users/${uid}/settings/studio`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'settings', 'studio'));
    if (!snap.exists()) return null;
    const data = snap.data();
    const rawStyle = data.captionStyle || {};
    const fontFamily: CaptionFontFamily = VALID_FONTS.includes(rawStyle.fontFamily)
      ? rawStyle.fontFamily
      : 'Plus Jakarta Sans';
    const voiceName: VoiceName = VALID_VOICES.includes(data.voiceName) ? data.voiceName : 'Kore';

    return {
      aspectRatio: data.aspectRatio === '16:9' ? '16:9' : '9:16',
      voiceName,
      durationSeconds: Math.min(60, Math.max(6, Number(data.durationSeconds) || 10)),
      lastActiveClipId: String(data.lastActiveClipId || '').slice(0, 128),
      lastPrompt: String(data.lastPrompt || '').slice(0, 1500),
      captionStyle: {
        preset: rawStyle.preset || 'kinetic-pop',
        fontFamily,
        position: rawStyle.position || 'bottom',
        accentColor: rawStyle.accentColor || '#3B82F6',
        fontSize: rawStyle.fontSize || 'md',
      },
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveStudioPreferences(
  uid: string,
  prefs: StudioPreferencesData
): Promise<void> {
  const path = `users/${uid}/settings/studio`;
  const resolvedFont: CaptionFontFamily = VALID_FONTS.includes(prefs.captionStyle.fontFamily)
    ? prefs.captionStyle.fontFamily
    : 'Plus Jakarta Sans';
  const resolvedVoice: VoiceName = VALID_VOICES.includes(prefs.voiceName)
    ? prefs.voiceName
    : 'Kore';

  try {
    await setDoc(doc(db, 'users', uid, 'settings', 'studio'), {
      ownerId: uid,
      aspectRatio: prefs.aspectRatio === '16:9' ? '16:9' : '9:16',
      voiceName: resolvedVoice,
      durationSeconds: Math.min(60, Math.max(6, Math.round(Number(prefs.durationSeconds) || 10))),
      lastActiveClipId: String(prefs.lastActiveClipId || '').slice(0, 128),
      lastPrompt: String(prefs.lastPrompt || '').slice(0, 1500),
      captionStyle: {
        preset: prefs.captionStyle.preset,
        fontFamily: resolvedFont,
        position: prefs.captionStyle.position,
        accentColor: String(prefs.captionStyle.accentColor || '#3B82F6').slice(0, 20),
        fontSize: prefs.captionStyle.fontSize,
      },
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

const pendingClipWrites = new Map<string, Promise<void>>();

export async function saveClipToFirestore(
  uid: string,
  clip: ClipProject | SavedClipSummary,
  captionStyle: CaptionStyleConfig
): Promise<void> {
  const clipId = sanitizeClipId(clip.id);
  const lockKey = `${uid}::${clipId}`;
  const prev = pendingClipWrites.get(lockKey) ?? Promise.resolve();

  const next = prev
    .catch(() => undefined)
    .then(async () => {
      const path = `users/${uid}/clips/${clipId}`;
      const clipRef = doc(db, 'users', uid, 'clips', clipId);

      const boundedSegments = clip.segments.slice(0, 16).map((seg) => ({
        narration: String(seg.narration || '').slice(0, 400),
        sceneVisual: {
          bgStart: String(seg.sceneVisual?.bgStart || '#0B0D11').slice(0, 20),
          bgEnd: String(seg.sceneVisual?.bgEnd || '#151B26').slice(0, 20),
          accent: String(seg.sceneVisual?.accent || '#3B82F6').slice(0, 20),
          motionType: seg.sceneVisual?.motionType || 'aurora-wave',
          motif: String(seg.sceneVisual?.motif || 'Scene').slice(0, 60),
          intensity: Number(seg.sceneVisual?.intensity || 6),
        },
      }));

      const boundedCues = clip.captionCues.slice(0, 60).map((cue) => ({
        id: String(cue.id || '').slice(0, 64),
        text: String(cue.text || '').slice(0, 300),
        startTime: Number(cue.startTime || 0),
        endTime: Number(cue.endTime || 0),
        words: (cue.words || []).slice(0, 40).map((w) => ({
          word: String(w.word || '').slice(0, 64),
          start: Number(w.start || 0),
          end: Number(w.end || 0),
        })),
      }));

      const rawSources: GroundingSource[] =
        'groundingSources' in clip && Array.isArray(clip.groundingSources)
          ? clip.groundingSources
          : [];
      const boundedSources = rawSources.slice(0, 10).map((s) => ({
        title: String(s.title || '').slice(0, 160),
        uri: String(s.uri || '').slice(0, 500),
      }));

      const clampedDuration = Math.min(60, Math.max(6, Math.round(Number(clip.durationSeconds) || 10)));
      const resolvedFont: CaptionFontFamily = VALID_FONTS.includes(captionStyle.fontFamily)
        ? captionStyle.fontFamily
        : 'Plus Jakarta Sans';
      const resolvedKind: ClipKind = clip.clipKind === 'clipping' ? 'clipping' : 'animation';
      const resolvedVoice: VoiceName = VALID_VOICES.includes(clip.voiceName) ? clip.voiceName : 'Kore';

      const audioDurationVal =
        'audioDuration' in clip
          ? Math.min(600, Math.max(0, Number(clip.audioDuration || clampedDuration)))
          : clampedDuration;

      const safeTitle = String(clip.title || '').trim().slice(0, 160) || 'Untitled Clip';
      const safePrompt = String(clip.prompt || '').trim().slice(0, 1500) || safeTitle;

      const safePayload = {
        clipKind: resolvedKind,
        title: safeTitle,
        prompt: safePrompt,
        aspectRatio: clip.aspectRatio === '16:9' ? '16:9' : '9:16',
        animationStyle: clip.animationStyle,
        visualEngine: clip.visualEngine,
        durationSeconds: clampedDuration,
        audioDuration: audioDurationVal,
        voiceName: resolvedVoice,
        voiceStyle:
          'voiceStyle' in clip ? String(clip.voiceStyle || '').slice(0, 500) : 'Expressive storyteller',
        visualPrompt:
          'visualPrompt' in clip ? String(clip.visualPrompt || '').slice(0, 2000) : '',
        narrationScript: String(clip.narrationScript || '').slice(0, 4000),
        locationLabel: String(clip.locationLabel || '').slice(0, 160),
        musicTitle:
          'musicTitle' in clip ? String(clip.musicTitle || '').slice(0, 160) : '',
        sourceUrl: String(clip.sourceUrl || '').slice(0, 500),
        sourceStartSec: Math.max(0, Number(clip.sourceStartSec || 0)),
        sourceEndSec: Math.max(0, Number(clip.sourceEndSec || 0)),
        hookReason: String(clip.hookReason || '').slice(0, 500),
        groundingSources: boundedSources,
        segments: boundedSegments,
        captionCues: boundedCues,
        captionStyle: {
          preset: captionStyle.preset,
          fontFamily: resolvedFont,
          position: captionStyle.position,
          accentColor: String(captionStyle.accentColor || '#3B82F6').slice(0, 20),
          fontSize: captionStyle.fontSize,
        },
        updatedAt: serverTimestamp(),
      };

      try {
        const existing = await getDoc(clipRef);
        if (!existing.exists()) {
          await setDoc(clipRef, {
            id: clipId,
            ownerId: uid,
            ...safePayload,
            createdAt: serverTimestamp(),
          });
        } else {
          await updateDoc(clipRef, safePayload);
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, path);
      }
    });

  pendingClipWrites.set(lockKey, next);
  try {
    await next;
  } finally {
    if (pendingClipWrites.get(lockKey) === next) {
      pendingClipWrites.delete(lockKey);
    }
  }
}

export async function deleteClipFromFirestore(
  uid: string,
  clipId: string
): Promise<void> {
  const safeId = sanitizeClipId(clipId);
  const path = `users/${uid}/clips/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'clips', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeUserClips(
  uid: string,
  onData: (clips: SavedClipSummary[]) => void,
  onError: (err: Error) => void
): () => void {
  const path = `users/${uid}/clips`;
  const clipsQuery = query(
    collection(db, 'users', uid, 'clips'),
    where('ownerId', '==', uid)
  );

  return onSnapshot(
    clipsQuery,
    (snapshot) => {
      const items: SavedClipSummary[] = snapshot.docs.map((docSnap) => {
        const data = docSnap.data();
        const createdTs = data.createdAt as Timestamp | undefined;
        const createdAt = createdTs?.toDate
          ? createdTs.toDate().toISOString()
          : new Date().toISOString();

        const aspectRatio: AspectRatio = data.aspectRatio === '16:9' ? '16:9' : '9:16';
        const validEngines: VisualEngine[] = ['omni', 'motion', 'upload', 'image', '3d-capture'];
        const visualEngine: VisualEngine = validEngines.includes(data.visualEngine)
          ? data.visualEngine
          : 'motion';
        const clipKind: ClipKind = data.clipKind === 'clipping' ? 'clipping' : 'animation';
        const rawStyle = data.captionStyle || {};
        const fontFamily: CaptionFontFamily = VALID_FONTS.includes(rawStyle.fontFamily)
          ? rawStyle.fontFamily
          : 'Plus Jakarta Sans';
        const voiceName: VoiceName = VALID_VOICES.includes(data.voiceName) ? data.voiceName : 'Kore';

        return {
          id: String(data.id || docSnap.id),
          clipKind,
          title: String(data.title || 'Untitled Clip'),
          prompt: String(data.prompt || ''),
          aspectRatio,
          animationStyle: data.animationStyle || 'cinematic-3d',
          visualEngine,
          durationSeconds: Math.min(60, Math.max(6, Number(data.durationSeconds) || 10)),
          audioDuration: Number(data.audioDuration || data.durationSeconds || 10),
          voiceName,
          voiceStyle: typeof data.voiceStyle === 'string' ? data.voiceStyle : 'Expressive storyteller',
          visualPrompt: typeof data.visualPrompt === 'string' ? data.visualPrompt : '',
          narrationScript: String(data.narrationScript || ''),
          segments: Array.isArray(data.segments) ? data.segments : [],
          captionCues: Array.isArray(data.captionCues) ? data.captionCues : [],
          captionStyle: {
            preset: rawStyle.preset || 'kinetic-pop',
            fontFamily,
            position: rawStyle.position || 'bottom',
            accentColor: rawStyle.accentColor || '#3B82F6',
            fontSize: rawStyle.fontSize || 'md',
          },
          locationLabel: typeof data.locationLabel === 'string' ? data.locationLabel : '',
          musicTitle: typeof data.musicTitle === 'string' ? data.musicTitle : '',
          sourceUrl: typeof data.sourceUrl === 'string' ? data.sourceUrl : '',
          sourceStartSec: Number(data.sourceStartSec || 0),
          sourceEndSec: Number(data.sourceEndSec || 0),
          hookReason: typeof data.hookReason === 'string' ? data.hookReason : '',
          groundingSources: Array.isArray(data.groundingSources) ? data.groundingSources : [],
          createdAt,
        };
      });

      items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}
