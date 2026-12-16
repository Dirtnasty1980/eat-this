import type { AvatarChoice } from '@/lib/firebase/useUserProfile';

export const avatarSrc = (id: AvatarChoice) => `/pics/avatar/${id}.webp?v=4`;
