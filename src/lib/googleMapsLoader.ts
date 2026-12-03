let googleMapsScriptPromise: Promise<void> | null = null;

function isGoogleMapsLoaded(): boolean {
  return Boolean(
    (window as Window & { google?: { maps?: unknown } }).google?.maps,
  );
}

export function loadGoogleMapsScript(apiKey: string): Promise<void> {
  const key = apiKey.trim();
  if (!key) return Promise.reject(new Error('Google Maps API key is missing.'));
  if (isGoogleMapsLoaded()) return Promise.resolve();
  if (googleMapsScriptPromise) return googleMapsScriptPromise;

  const script = document.createElement('script');
  script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&libraries=places,marker&v=weekly`;
  script.async = true;
  script.defer = true;
  script.dataset.handicraftGoogleMaps = 'true';

  googleMapsScriptPromise = new Promise<void>((resolve, reject) => {
    script.addEventListener('load', () => {
      if (isGoogleMapsLoaded()) {
        resolve();
        return;
      }
      script.remove();
      reject(new Error('Google Maps script loaded without its API.'));
    }, { once: true });
    script.addEventListener('error', () => {
      script.remove();
      googleMapsScriptPromise = null;
      reject(new Error('Google Maps script could not be loaded.'));
    }, { once: true });
    document.head.appendChild(script);
  }).catch((error: unknown) => {
    googleMapsScriptPromise = null;
    throw error;
  });

  return googleMapsScriptPromise;
}
