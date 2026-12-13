/** Calls the JSON API. A lost session reloads the page, which shows the sign-in screen. */
export async function api(method, path, body) {
  const response = await fetch(`/api${path}`, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  if (response.status === 401) {
    location.reload();
    throw new Error('Signed out');
  }
  // An error from a proxy in front of the app may not be JSON.
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.error || response.statusText);
  return data;
}
