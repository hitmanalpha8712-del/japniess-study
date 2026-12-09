import { useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth, signInWithGoogle, testConnection } from './lib/firebase';
import {
  ensureUserProfile,
  sanitizeInviteToken,
  sanitizeRoomCode,
} from './lib/firestoreActions';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthLanding } from './components/AuthLanding';
import { StudyWorkspace } from './components/StudyWorkspace';
import { OfflineIndicator } from './components/PWAInstallButton';

export interface PendingInvite {
  roomId: string;
  inviteToken: string;
}

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [pendingInvite, setPendingInvite] = useState<PendingInvite | null>(() => {
    const params = new URLSearchParams(window.location.search);
    const room = sanitizeRoomCode(params.get('room') || '');
    const inviteToken = sanitizeInviteToken(params.get('invite') || '');
    if (room.length >= 4 && inviteToken.length >= 12) {
      return { roomId: room, inviteToken };
    }
    return null;
  });

  useEffect(() => {
    void testConnection();
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      if (nextUser) {
        try {
          await ensureUserProfile(nextUser);
        } catch (err) {
          console.error('Failed to sync user profile:', err);
        }
      }
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  const handleSignIn = async () => {
    setAuthError(null);
    setSigningIn(true);
    try {
      await signInWithGoogle();
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Unable to sign in with Google.';
      if (!msg.includes('popup-closed-by-user')) {
        setAuthError(msg);
      }
    } finally {
      setSigningIn(false);
    }
  };

  const handleClearPendingInvite = () => {
    setPendingInvite(null);
    if (window.location.search.includes('room=') || window.location.search.includes('invite=')) {
      const url = new URL(window.location.href);
      url.searchParams.delete('room');
      url.searchParams.delete('invite');
      window.history.replaceState({}, '', url.toString());
    }
  };

  return (
    <ErrorBoundary>
      {!authReady ? (
        <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center text-sm text-slate-500">
          Loading NihongoManabi...
        </div>
      ) : user ? (
        <StudyWorkspace
          user={user}
          pendingInvite={pendingInvite}
          onClearPendingInvite={handleClearPendingInvite}
        />
      ) : (
        <AuthLanding
          onSignIn={handleSignIn}
          signingIn={signingIn}
          authError={authError}
          hasPendingInvite={Boolean(pendingInvite)}
        />
      )}
      <OfflineIndicator />
    </ErrorBoundary>
  );
}
