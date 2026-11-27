import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';

let googleScript;
function loadGoogle() {
  if (window.google?.accounts?.id) return Promise.resolve();
  if (!googleScript)
    googleScript = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      script.onload = () => {
        if (window.google?.accounts?.id) resolve();
        else {
          googleScript = null;
          script.remove();
          reject(new Error('Google нэвтрэх үйлчилгээг ачаалж чадсангүй.'));
        }
      };
      script.onerror = () => {
        googleScript = null;
        script.remove();
        reject(new Error('Google нэвтрэх үйлчилгээнд холбогдсонгүй. Дахин оролдоорой.'));
      };
      document.head.append(script);
    });
  return googleScript;
}

export function useGoogleAuth({ onAuthenticated }) {
  const [signup, setSignup] = useState(false),
    [error, setError] = useState(''),
    [loading, setLoading] = useState(true),
    [retry, setRetry] = useState(0);
  const buttonRef = useRef(null),
    submitting = useRef(false);
  useEffect(() => {
    let disposed = false,
      observer;
    setLoading(true);
    buttonRef.current?.replaceChildren();
    (async () => {
      try {
        const config = await api('/auth/config');
        if (disposed) return;
        if (!config.configured)
          throw new Error(
            'Google нэвтрэх тохиргоо хийгдээгүй байна. Серверийн GOOGLE_CLIENT_ID тохиргоог нэмнэ үү.',
          );
        await loadGoogle();
        if (disposed) return;
        window.google.accounts.id.initialize({
          client_id: config.clientId,
          nonce: config.nonce,
          auto_select: false,
          callback: async ({ credential }) => {
            if (disposed || submitting.current) return;
            submitting.current = true;
            setLoading(true);
            setError('');
            try {
              const result = await api('/auth/google', 'POST', { credential });
              if (!disposed) onAuthenticated(result.user);
            } catch (e) {
              if (!disposed) {
                setError(e.message);
                setRetry((value) => value + 1);
              }
            } finally {
              submitting.current = false;
              if (!disposed) setLoading(false);
            }
          },
        });
        let lastWidth = 0;
        const render = () => {
          if (disposed || !buttonRef.current) return;
          const width = Math.min(
            360,
            Math.max(200, Math.round(buttonRef.current.getBoundingClientRect().width || 340)),
          );
          if (width === lastWidth && buttonRef.current.childElementCount) return;
          lastWidth = width;
          buttonRef.current.replaceChildren();
          window.google.accounts.id.renderButton(buttonRef.current, {
            theme: 'outline',
            size: 'large',
            shape: 'rectangular',
            text: signup ? 'signup_with' : 'signin_with',
            width,
          });
        };
        render();
        if (window.ResizeObserver) {
          observer = new ResizeObserver(render);
          observer.observe(buttonRef.current);
        }
      } catch (e) {
        if (!disposed) setError(e.message);
      } finally {
        if (!disposed) setLoading(false);
      }
    })();
    return () => {
      disposed = true;
      observer?.disconnect();
    };
  }, [signup, retry, onAuthenticated]);
  return { signup, setSignup, error, setError, loading, retry: setRetry, buttonRef };
}
