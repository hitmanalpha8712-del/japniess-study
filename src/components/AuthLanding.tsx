import { useState } from 'react';
import { BookOpen, MessageSquare, Video, ArrowRight, CheckCircle2, Lock } from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { PWAInstallButton } from './PWAInstallButton';

interface AuthLandingProps {
  onSignIn: () => Promise<void>;
  signingIn: boolean;
  authError: string | null;
  hasPendingInvite: boolean;
}

export function AuthLanding({
  onSignIn,
  signingIn,
  authError,
  hasPendingInvite,
}: AuthLandingProps) {
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [alcoveImgFailed, setAlcoveImgFailed] = useState(false);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* 3-Zone Top Bar Contract */}
      <header className="w-full border-b border-slate-200 bg-white">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between gap-8">
          <a href="#top" className="whitespace-nowrap shrink-0">
            <BrandLogo />
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
            <a href="#study-tools" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Study Tools
            </a>
            <a href="#live-chat" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Live Chat
            </a>
            <a href="#voice-video" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Voice &amp; Video
            </a>
            <a href="#how-it-works" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Private Invites
            </a>
          </nav>

          <div className="shrink-0 flex items-center gap-2.5">
            <PWAInstallButton compact />
            <button
              type="button"
              onClick={() => void onSignIn()}
              disabled={signingIn}
              className="px-4 py-2 text-sm font-medium text-white bg-sky-600 hover:bg-sky-700 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              {signingIn ? 'Signing In...' : 'Sign In'}
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="flex-1">
        {/* Hero Split */}
        <section className="max-w-7xl mx-auto px-6 py-12 lg:py-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center">
              {hasPendingInvite && (
                <p className="inline-flex items-center gap-1.5 text-sm font-medium text-sky-700 mb-3">
                  <Lock className="w-4 h-4 shrink-0" />
                  <span>Private room invite link detected · Sign in to enter</span>
                </p>
              )}

              <h1
                className="font-display font-bold text-slate-900 tracking-tight leading-[1.12] mb-5"
                style={{ fontSize: 'clamp(2.25rem, 4vw, 3.5rem)', textWrap: 'balance' }}
              >
                Learn Japanese together, chat freely, and practice speaking on live calls.
              </h1>

              <p className="text-base lg:text-lg text-slate-600 leading-relaxed max-w-xl mb-8">
                Create an invite-only Japanese study room for Hiragana, Katakana, Kanji, and JLPT
                prep. Share notes, drill flashcards, write kana on a live whiteboard, message your
                group, and start voice or video calls—only with people you invite.
              </p>

              <div className="flex flex-wrap items-center gap-3 mb-6">
                <button
                  type="button"
                  onClick={() => void onSignIn()}
                  disabled={signingIn}
                  className="inline-flex items-center gap-2.5 px-6 py-3 text-sm font-semibold text-white bg-sky-600 hover:bg-sky-700 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
                >
                  <span>{signingIn ? 'Connecting Account...' : 'Continue with Google'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                <PWAInstallButton />
              </div>

              {authError && (
                <p role="alert" className="text-sm text-red-600 mb-4">
                  {authError}
                </p>
              )}

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-medium text-slate-500 pt-4 border-t border-slate-200">
                <span>Kana &amp; Kanji Notes</span>
                <span aria-hidden="true">·</span>
                <span>JLPT Flashcards</span>
                <span aria-hidden="true">·</span>
                <span>Invite-Link Only</span>
                <span aria-hidden="true">·</span>
                <span>Live Chat &amp; Calls</span>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="h-full min-h-[320px] lg:min-h-[440px] rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
                {!heroImgFailed ? (
                  <img
                    src="/src/assets/images/hero_study_desk_1796786047214.jpg"
                    alt="Minimalist wooden study desk by a bright window with open notebook and laptop"
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImgFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center bg-slate-100 text-slate-600">
                    <BookOpen className="w-10 h-10 mb-3 text-sky-600" />
                    <p className="font-display font-semibold text-slate-900">NihongoManabi Desk</p>
                    <p className="text-sm text-slate-500 mt-1">Japanese study, chat, and calls</p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Three Pillars */}
        <section className="border-t border-slate-200 bg-white">
          <div className="max-w-7xl mx-auto px-6 py-14 grid grid-cols-1 md:grid-cols-3 gap-10">
            <div id="study-tools">
              <div className="w-10 h-10 rounded-lg bg-sky-50 text-sky-700 flex items-center justify-center mb-4">
                <BookOpen className="w-5 h-5" />
              </div>
              <h2 className="font-display text-lg font-semibold text-slate-900 mb-2">
                01. Japanese Study Desk
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                Organize grammar notes, vocabulary flashcards, study goals, and stroke-order
                practice on a live whiteboard with a synced Pomodoro focus timer.
              </p>
            </div>

            <div id="live-chat">
              <div className="w-10 h-10 rounded-lg bg-sky-50 text-sky-700 flex items-center justify-center mb-4">
                <MessageSquare className="w-5 h-5" />
              </div>
              <h2 className="font-display text-lg font-semibold text-slate-900 mb-2">
                02. Instant Room Chat
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                Practice writing Japanese sentences in real time, share grammar notes directly into
                chat, and discuss questions with your private group.
              </p>
            </div>

            <div id="voice-video">
              <div className="w-10 h-10 rounded-lg bg-sky-50 text-sky-700 flex items-center justify-center mb-4">
                <Video className="w-5 h-5" />
              </div>
              <h2 className="font-display text-lg font-semibold text-slate-900 mb-2">
                03. Speaking &amp; Video Calls
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                Start a voice huddle for conversation practice or turn on camera and screen sharing
                to review textbook pages and kanji together live.
              </p>
            </div>
          </div>
        </section>

        {/* Invite-Only Section */}
        <section id="how-it-works" className="border-t border-slate-200 bg-slate-50">
          <div className="max-w-7xl mx-auto px-6 py-14 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-5">
              <div className="rounded-xl overflow-hidden border border-slate-200 bg-white aspect-[4/3]">
                {!alcoveImgFailed ? (
                  <img
                    src="/src/assets/images/study_alcove_minimal_1796786047465.jpg"
                    alt="Quiet modern study room alcove with light oak shelving"
                    referrerPolicy="no-referrer"
                    onError={() => setAlcoveImgFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center bg-slate-100 text-slate-500">
                    <BookOpen className="w-10 h-10" />
                  </div>
                )}
              </div>
            </div>

            <div className="lg:col-span-7 space-y-6">
              <h2 className="font-display text-2xl font-semibold text-slate-900">
                Private rooms where only your invited friends can join
              </h2>

              <div className="space-y-4">
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">
                      Protected by a secret invite link
                    </h3>
                    <p className="text-sm text-slate-600">
                      Rooms cannot be guessed or browsed publicly. Only someone you send the
                      private invite link to can enter.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">
                      Pause or reset links anytime
                    </h3>
                    <p className="text-sm text-slate-600">
                      As the room host, you can pause invites, reset the link to invalidate old URLs,
                      or remove any member immediately.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">
                      Study, chat, and call in one place
                    </h3>
                    <p className="text-sm text-slate-600">
                      Keep all your Japanese notes, flashcards, messages, and voice/video sessions
                      together in your private room.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="max-w-7xl mx-auto px-6 py-5 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
          <span>NihongoManabi · Private Japanese Study, Chat &amp; Calling</span>
          <span>Invite-link protected rooms</span>
        </div>
      </footer>
    </div>
  );
}
