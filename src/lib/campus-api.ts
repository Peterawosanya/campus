import type { MembershipWithSchool, UserProfile } from '@/types';

export interface Account {
  user: { id: string };
  profile: UserProfile | null;
  platformAccess: boolean;
  memberships: MembershipWithSchool[];
}

export async function campusRequest<T>(path: string, body?: object, signal?: AbortSignal): Promise<T> {
  let response: Response;
  try {
    response = await fetch('/api' + path, {
      signal,
      ...(body === undefined ? {} : {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }),
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new Error('Could not connect to CampusOS. Check that the Node server is running.');
  }

  if (response.status === 204) return undefined as T;
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) {
    throw new Error(result?.message ?? 'CampusOS API is unavailable. Check the Node server and /api routing.');
  }
  return result as T;
}
