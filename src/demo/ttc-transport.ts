/** Stands in for services/ttc-transport.ts: nothing is sent anywhere, ttc.ts answers from this page's memory. */
let answers: ((path: string, now: number) => Promise<unknown>) | null = null;

export function answerWith(answer: NonNullable<typeof answers>) {
  answers = answer;
}

export async function askTtc(target: string, _init?: RequestInit): Promise<Response> {
  const path = new URL(target, 'https://demo.invalid').searchParams.get('path');
  const body = path && answers ? await answers(path, Date.now()) : undefined;
  return body === undefined ? new Response(null, { status: 404 }) : Response.json(body);
}
