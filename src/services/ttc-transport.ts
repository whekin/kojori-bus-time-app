/** The one place where a question to TTC leaves the app. The demo on the website answers here by itself, see src/demo. */
export function askTtc(target: string, init: RequestInit): Promise<Response> {
  return fetch(target, init);
}
