import React, { useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import {
  AlertCircle,
  Check,
  Loader2,
  LogOut,
  Mail,
  RefreshCw,
  Search,
  Send,
  Wand2,
} from 'lucide-react';
import { CaptionStyleConfig, ClipProject } from '../types/clip';
import { generateSrtContent } from '../utils/captions';
import { exportClipToWebm } from '../utils/webmExporter';
import {
  blobToBase64,
  EmailAttachment,
  GmailMessageSummary,
  listGmailMessages,
  saveGmailDraft,
  sendGmailMessage,
} from '../utils/gmailApi';
import {
  clearCachedToken,
  getAccessToken,
  googleSignIn,
  initAuth,
  logout,
} from '../utils/gmailAuth';

interface GmailWorkspaceProps {
  project: ClipProject;
  captionStyle: CaptionStyleConfig;
  onUseEmailAsPrompt: (promptText: string) => void;
}

interface PendingAction {
  mode: 'send' | 'draft';
  to: string;
  subject: string;
  bodyText: string;
  attachSrt: boolean;
  attachWebm: boolean;
}

export const GmailWorkspace: React.FC<GmailWorkspaceProps> = ({
  project,
  captionStyle,
  onUseEmailAsPrompt,
}) => {
  const [needsAuth, setNeedsAuth] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Inbox state
  const [messages, setMessages] = useState<GmailMessageSummary[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoadingInbox, setIsLoadingInbox] = useState(false);
  const [inboxError, setInboxError] = useState<string | null>(null);
  const [selectedMessage, setSelectedMessage] = useState<GmailMessageSummary | null>(null);

  // Compose & Share state
  const [toEmail, setToEmail] = useState('');
  const [subject, setSubject] = useState(`ClipForge 9:16 Clip: ${project.title}`);
  const [bodyText, setBodyText] = useState(
    `Here is the generated 9:16 clip script for "${project.title}":\n\n${project.narrationScript}`
  );
  const [attachSrt, setAttachSrt] = useState(true);
  const [attachWebm, setAttachWebm] = useState(false);

  // Confirmation & send progress
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [sendProgressLabel, setSendProgressLabel] = useState<string | null>(null);
  const [sendStatus, setSendStatus] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  useEffect(() => {
    setSubject(`ClipForge 9:16 Clip: ${project.title}`);
    setBodyText(
      `Here is the generated 9:16 clip script for "${project.title}":\n\n${project.narrationScript}`
    );
  }, [project.id, project.title, project.narrationScript]);

  const loadInbox = async (query = searchQuery) => {
    const token = await getAccessToken();
    if (!token) {
      setNeedsAuth(true);
      return;
    }
    setIsLoadingInbox(true);
    setInboxError(null);
    try {
      const items = await listGmailMessages(token, query, 12);
      setMessages(items);
      if (items.length > 0 && !selectedMessage) {
        setSelectedMessage(items[0]);
      }
    } catch (err) {
      const status = (err as { status?: number })?.status;
      if (status === 401) {
        clearCachedToken();
        setNeedsAuth(true);
      }
      setInboxError(err instanceof Error ? err.message : 'Unable to load Gmail messages.');
    } finally {
      setIsLoadingInbox(false);
    }
  };

  useEffect(() => {
    const unsubscribe = initAuth(
      (authedUser) => {
        setUser(authedUser);
        setNeedsAuth(false);
        loadInbox('');
      },
      () => {
        setUser(null);
        setNeedsAuth(true);
      }
    );
    return () => unsubscribe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleLogin = async () => {
    setIsLoggingIn(true);
    setAuthError(null);
    try {
      const result = await googleSignIn();
      if (result) {
        setUser(result.user);
        setNeedsAuth(false);
        await loadInbox('');
      }
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Google sign-in was cancelled or failed.'
      );
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleSignOut = async () => {
    await logout();
    setUser(null);
    setMessages([]);
    setSelectedMessage(null);
    setNeedsAuth(true);
  };

  const handleRequestAction = (mode: 'send' | 'draft') => {
    setSendStatus(null);
    if (mode === 'send' && !toEmail.trim()) {
      setSendStatus({
        type: 'error',
        message: 'Enter a recipient email address before sending.',
      });
      return;
    }
    setPendingAction({
      mode,
      to: toEmail.trim(),
      subject: subject.trim() || `ClipForge Clip: ${project.title}`,
      bodyText,
      attachSrt,
      attachWebm,
    });
  };

  const handleConfirmSendOrDraft = async () => {
    if (!pendingAction) return;
    const action = pendingAction;
    setIsSending(true);
    setSendStatus(null);

    try {
      const token = await getAccessToken();
      if (!token) {
        setPendingAction(null);
        setNeedsAuth(true);
        return;
      }

      const attachments: EmailAttachment[] = [];
      const slug = project.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'clipforge-clip';

      if (action.attachSrt && project.captionCues.length > 0) {
        setSendProgressLabel('Preparing .SRT captions...');
        const srtText = generateSrtContent(project.captionCues);
        const srtBlob = new Blob([srtText], { type: 'text/plain;charset=utf-8' });
        attachments.push({
          filename: `${slug}.srt`,
          mimeType: 'application/x-subrip',
          base64Data: await blobToBase64(srtBlob),
        });
      }

      if (action.attachWebm) {
        setSendProgressLabel('Rendering 9:16 WebM (0%)...');
        const webmBlob = await exportClipToWebm({
          duration: project.audioDuration || project.durationSeconds,
          aspectRatio: project.aspectRatio || '9:16',
          videoUrl: project.videoDataUrl,
          backdropImageUrl: project.backdropImageUrl || null,
          audioUrl: project.audioDataUrl,
          musicUrl: project.musicDataUrl || null,
          segments: project.segments,
          cues: project.captionCues,
          styleConfig: captionStyle,
          visualEngine: project.visualEngine,
          onProgress: (pct) => {
            setSendProgressLabel(`Rendering WebM (${pct}%)...`);
          },
        });
        attachments.push({
          filename: `${slug}.webm`,
          mimeType: 'video/webm',
          base64Data: await blobToBase64(webmBlob),
        });
      }

      setSendProgressLabel(
        action.mode === 'send' ? 'Sending email via Gmail...' : 'Saving draft in Gmail...'
      );

      if (action.mode === 'send') {
        await sendGmailMessage(token, {
          to: action.to,
          subject: action.subject,
          bodyText: action.bodyText,
          attachments,
        });
        setSendStatus({
          type: 'success',
          message: `Email sent to ${action.to}.`,
        });
      } else {
        await saveGmailDraft(token, {
          to: action.to,
          subject: action.subject,
          bodyText: action.bodyText,
          attachments,
        });
        setSendStatus({
          type: 'success',
          message: 'Draft saved to your Gmail account.',
        });
      }
      setPendingAction(null);
    } catch (err) {
      const status = (err as { status?: number })?.status;
      if (status === 401) {
        clearCachedToken();
        setNeedsAuth(true);
      }
      setSendStatus({
        type: 'error',
        message: err instanceof Error ? err.message : 'Gmail request failed.',
      });
      setPendingAction(null);
    } finally {
      setIsSending(false);
      setSendProgressLabel(null);
    }
  };

  if (needsAuth) {
    return (
      <main className="flex-1 flex items-center justify-center px-6 py-12 bg-[#0B0D11]">
        <div className="max-w-md w-full rounded-2xl bg-[#13161D] border border-white/[0.08] p-8 text-center">
          <div className="w-12 h-12 rounded-2xl bg-[#1B1F29] border border-white/[0.08] flex items-center justify-center mx-auto mb-5 text-[#3B82F6]">
            <Mail className="w-5 h-5" />
          </div>
          <h1 className="font-display text-xl font-bold text-[#F4F5F7]">
            Connect Gmail to ClipForge
          </h1>
          <p className="text-sm text-[#8B93A7] mt-2 leading-relaxed">
            Sign in with Google to turn emails from your inbox into automated 9:16 clips, or send finished scripts, SRT captions, and rendered WebM videos directly via Gmail.
          </p>

          <div className="mt-6 flex justify-center">
            <button
              type="button"
              onClick={handleLogin}
              disabled={isLoggingIn}
              className="gsi-material-button"
            >
              <div className="gsi-material-button-state" />
              <div className="gsi-material-button-content-wrapper">
                <div className="gsi-material-button-icon">
                  <svg
                    version="1.1"
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 48 48"
                    style={{ display: 'block' }}
                  >
                    <path
                      fill="#EA4335"
                      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                    />
                    <path
                      fill="#4285F4"
                      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                    />
                    <path
                      fill="#34A853"
                      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                    />
                    <path fill="none" d="M0 0h48v48H0z" />
                  </svg>
                </div>
                <span className="gsi-material-button-contents">
                  {isLoggingIn ? 'Signing in...' : 'Sign in with Google'}
                </span>
              </div>
            </button>
          </div>

          {authError && (
            <p className="mt-4 text-xs text-rose-400 leading-relaxed">{authError}</p>
          )}
        </div>
      </main>
    );
  }

  return (
    <main className="flex-1 overflow-y-auto px-6 py-6 bg-[#0B0D11]">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Account Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-white/[0.08]">
          <div>
            <h1 className="font-display text-lg font-bold text-[#F4F5F7]">
              Gmail Workspace
            </h1>
            <p className="text-xs text-[#8B93A7] mt-0.5">
              Signed in as <span className="text-[#F4F5F7]">{user?.email || 'Google Account'}</span>
            </p>
          </div>

          <button
            type="button"
            onClick={handleSignOut}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#13161D] hover:bg-[#1B1F29] border border-white/[0.08] text-xs font-medium text-[#A3ACBE] hover:text-[#F4F5F7] transition-colors cursor-pointer self-start sm:self-auto whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Inbox to Clip */}
          <section className="lg:col-span-7 rounded-2xl bg-[#13161D] border border-white/[0.08] overflow-hidden">
            <div className="p-4 border-b border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-[#F4F5F7]">
                  Inbox to 9:16 Clip
                </h2>
                <p className="text-xs text-[#8B93A7]">
                  Turn any newsletter, brief, or thread into a narrated video prompt
                </p>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  loadInbox(searchQuery);
                }}
                className="flex items-center gap-2"
              >
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#7D8599] absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search Gmail..."
                    className="w-44 sm:w-52 rounded-lg bg-[#0B0D11] border border-white/[0.1] focus:border-[#3B82F6] focus:outline-none pl-8 pr-3 py-1.5 text-xs text-[#F4F5F7]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={isLoadingInbox}
                  aria-label="Refresh Gmail messages"
                  className="p-1.5 rounded-lg bg-[#0B0D11] hover:bg-[#1B1F29] border border-white/[0.08] text-[#A3ACBE] hover:text-[#F4F5F7] transition-colors cursor-pointer"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${isLoadingInbox ? 'animate-spin' : ''}`}
                  />
                </button>
              </form>
            </div>

            {inboxError && (
              <div className="p-4 border-b border-white/[0.08] bg-rose-500/10 flex items-center gap-2 text-xs text-rose-300">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{inboxError}</span>
              </div>
            )}

            <div className="divide-y divide-white/[0.06] max-h-[420px] overflow-y-auto">
              {isLoadingInbox && messages.length === 0 ? (
                <div className="p-8 text-center text-xs text-[#8B93A7]">
                  <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2 text-[#3B82F6]" />
                  Loading messages from Gmail...
                </div>
              ) : messages.length === 0 ? (
                <div className="p-8 text-center text-xs text-[#8B93A7]">
                  No messages matched your query.
                </div>
              ) : (
                messages.map((msg) => {
                  const isSelected = selectedMessage?.id === msg.id;
                  return (
                    <div
                      key={msg.id}
                      onClick={() => setSelectedMessage(msg)}
                      className={`p-4 cursor-pointer transition-colors ${
                        isSelected ? 'bg-[#3B82F6]/10' : 'hover:bg-white/[0.02]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[#F4F5F7] truncate">
                            {msg.subject}
                          </div>
                          <div className="text-[11px] text-[#8B93A7] truncate mt-0.5">
                            {msg.from}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            const summaryText = msg.bodyText.slice(0, 700);
                            onUseEmailAsPrompt(
                              `Create a captivating 9:16 summary clip about "${msg.subject}": ${summaryText}`
                            );
                          }}
                          className="px-2.5 py-1 rounded-md bg-[#2563EB] hover:bg-[#3B82F6] text-[11px] font-semibold text-white inline-flex items-center gap-1 shrink-0 whitespace-nowrap cursor-pointer"
                        >
                          <Wand2 className="w-3 h-3" />
                          <span>Turn into Clip</span>
                        </button>
                      </div>
                      <p className="text-xs text-[#9BA3B8] line-clamp-2 mt-1.5">
                        {msg.snippet}
                      </p>
                    </div>
                  );
                })
              )}
            </div>

            {selectedMessage && (
              <div className="p-4 border-t border-white/[0.08] bg-[#0B0D11]">
                <div className="flex items-center justify-between gap-3 mb-2">
                  <span className="text-xs font-semibold text-[#F4F5F7] truncate">
                    {selectedMessage.subject}
                  </span>
                  <span className="text-[11px] font-mono text-[#7D8599] shrink-0">
                    {selectedMessage.date.slice(0, 22)}
                  </span>
                </div>
                <p className="text-xs text-[#9BA3B8] max-h-28 overflow-y-auto whitespace-pre-wrap leading-relaxed">
                  {selectedMessage.bodyText}
                </p>
              </div>
            )}
          </section>

          {/* Right: Share Active Clip via Gmail */}
          <section className="lg:col-span-5 rounded-2xl bg-[#13161D] border border-white/[0.08] p-5 space-y-4">
            <div>
              <h2 className="text-sm font-semibold text-[#F4F5F7]">
                Send Clip Assets via Gmail
              </h2>
              <p className="text-xs text-[#8B93A7] mt-0.5">
                Deliver your script, SRT captions, and rendered 9:16 WebM clip
              </p>
            </div>

            <div>
              <label
                htmlFor="gmail-to"
                className="block text-xs font-medium text-[#A3ACBE] mb-1.5"
              >
                Recipient (To)
              </label>
              <input
                id="gmail-to"
                type="email"
                value={toEmail}
                onChange={(e) => setToEmail(e.target.value)}
                placeholder="teammate@example.com"
                className="w-full rounded-lg bg-[#0B0D11] border border-white/[0.1] focus:border-[#3B82F6] focus:outline-none px-3 py-2 text-xs text-[#F4F5F7]"
              />
            </div>

            <div>
              <label
                htmlFor="gmail-subject"
                className="block text-xs font-medium text-[#A3ACBE] mb-1.5"
              >
                Subject
              </label>
              <input
                id="gmail-subject"
                type="text"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="w-full rounded-lg bg-[#0B0D11] border border-white/[0.1] focus:border-[#3B82F6] focus:outline-none px-3 py-2 text-xs text-[#F4F5F7]"
              />
            </div>

            <div>
              <label
                htmlFor="gmail-body"
                className="block text-xs font-medium text-[#A3ACBE] mb-1.5"
              >
                Email Body (Script &amp; Notes)
              </label>
              <textarea
                id="gmail-body"
                rows={5}
                value={bodyText}
                onChange={(e) => setBodyText(e.target.value)}
                className="w-full rounded-lg bg-[#0B0D11] border border-white/[0.1] focus:border-[#3B82F6] focus:outline-none px-3 py-2 text-xs text-[#F4F5F7] resize-none"
              />
            </div>

            <div className="space-y-2 pt-1">
              <label className="flex items-center gap-2.5 text-xs text-[#F4F5F7] cursor-pointer">
                <input
                  type="checkbox"
                  checked={attachSrt}
                  onChange={(e) => setAttachSrt(e.target.checked)}
                  className="rounded border-white/20 bg-[#0B0D11] text-[#2563EB]"
                />
                <span>Attach timed .SRT subtitles ({project.captionCues.length} cues)</span>
              </label>

              <label className="flex items-center gap-2.5 text-xs text-[#F4F5F7] cursor-pointer">
                <input
                  type="checkbox"
                  checked={attachWebm}
                  onChange={(e) => setAttachWebm(e.target.checked)}
                  className="rounded border-white/20 bg-[#0B0D11] text-[#2563EB]"
                />
                <span>Render &amp; attach 9:16 burned-in .WebM video</span>
              </label>
            </div>

            {sendStatus && (
              <div
                className={`p-3 rounded-lg text-xs flex items-center gap-2 ${
                  sendStatus.type === 'success'
                    ? 'bg-emerald-500/10 text-emerald-300 border border-emerald-500/20'
                    : 'bg-rose-500/10 text-rose-300 border border-rose-500/20'
                }`}
              >
                {sendStatus.type === 'success' ? (
                  <Check className="w-4 h-4 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0" />
                )}
                <span>{sendStatus.message}</span>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => handleRequestAction('draft')}
                disabled={isSending}
                className="py-2 px-3 rounded-xl bg-[#0B0D11] hover:bg-[#1B1F29] border border-white/[0.1] text-xs font-medium text-[#F4F5F7] transition-colors cursor-pointer whitespace-nowrap"
              >
                Save Gmail Draft
              </button>
              <button
                type="button"
                onClick={() => handleRequestAction('send')}
                disabled={isSending}
                className="py-2 px-3 rounded-xl bg-[#2563EB] hover:bg-[#3B82F6] text-xs font-semibold text-white inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Send Email</span>
              </button>
            </div>
          </section>
        </div>
      </div>

      {/* Explicit User Confirmation Modal before Sending / Drafting */}
      {pendingAction && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="gmail-confirm-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4"
        >
          <div className="max-w-md w-full rounded-2xl bg-[#13161D] border border-white/[0.12] p-6 space-y-4">
            <h3
              id="gmail-confirm-title"
              className="font-display text-base font-bold text-[#F4F5F7]"
            >
              {pendingAction.mode === 'send'
                ? 'Confirm Sending Email via Gmail?'
                : 'Confirm Saving Draft in Gmail?'}
            </h3>

            <div className="rounded-xl bg-[#0B0D11] border border-white/[0.08] p-3.5 space-y-1.5 text-xs">
              {pendingAction.to && (
                <div>
                  <span className="text-[#8B93A7]">To: </span>
                  <span className="text-[#F4F5F7] font-medium">{pendingAction.to}</span>
                </div>
              )}
              <div>
                <span className="text-[#8B93A7]">Subject: </span>
                <span className="text-[#F4F5F7] font-medium">{pendingAction.subject}</span>
              </div>
              <div>
                <span className="text-[#8B93A7]">Attachments: </span>
                <span className="text-[#F4F5F7]">
                  {[
                    pendingAction.attachSrt ? '.SRT Captions' : null,
                    pendingAction.attachWebm ? '9:16 Burned-In .WebM' : null,
                  ]
                    .filter(Boolean)
                    .join(', ') || 'None'}
                </span>
              </div>
            </div>

            {sendProgressLabel && (
              <div className="flex items-center gap-2 text-xs text-[#60A5FA]">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>{sendProgressLabel}</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                disabled={isSending}
                onClick={() => setPendingAction(null)}
                className="px-4 py-2 rounded-lg bg-[#0B0D11] hover:bg-[#1B1F29] border border-white/[0.1] text-xs font-medium text-[#F4F5F7] cursor-pointer disabled:opacity-45"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isSending}
                onClick={handleConfirmSendOrDraft}
                className="px-4 py-2 rounded-lg bg-[#2563EB] hover:bg-[#3B82F6] text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
              >
                {isSending ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Processing...</span>
                  </>
                ) : (
                  <span>
                    {pendingAction.mode === 'send' ? 'Confirm & Send' : 'Confirm & Save Draft'}
                  </span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
};
