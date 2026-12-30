export type FindMyBitesSocialId =
  | 'instagram'
  | 'facebook'
  | 'facebook-group'
  | 'threads'
  | 'x'
  | 'youtube'
  | 'pinterest'
  | 'linkedin'
  | 'whatsapp';

export interface FindMyBitesSocialLink {
  id: FindMyBitesSocialId;
  name: string;
  ariaLabel: string;
  url: string;
  showInHeader?: boolean;
}

export const FINDMYBITES_SOCIAL_LINKS: readonly FindMyBitesSocialLink[] = [
  {
    id: 'instagram',
    name: 'Instagram',
    ariaLabel: 'Follow FindMyBites on Instagram',
    url: 'https://www.instagram.com/findmybites.app',
    showInHeader: true,
  },
  {
    id: 'facebook',
    name: 'Facebook',
    ariaLabel: 'Follow FindMyBites on Facebook',
    url: 'https://www.facebook.com/findmybites',
    showInHeader: true,
  },
  {
    id: 'facebook-group',
    name: 'Facebook Group',
    ariaLabel: 'Join the FindMyBites Facebook Group',
    url: 'https://www.facebook.com/groups/findmybites',
  },
  {
    id: 'threads',
    name: 'Threads',
    ariaLabel: 'Follow FindMyBites on Threads',
    url: 'https://www.threads.com/@findmybites.app',
  },
  {
    id: 'x',
    name: 'X',
    ariaLabel: 'Follow FindMyBites on X',
    url: 'https://x.com/findmybitesapp',
    showInHeader: true,
  },
  {
    id: 'youtube',
    name: 'YouTube',
    ariaLabel: 'Subscribe to FindMyBites on YouTube',
    url: 'https://www.youtube.com/@findmybites',
    showInHeader: true,
  },
  {
    id: 'pinterest',
    name: 'Pinterest',
    ariaLabel: 'Follow FindMyBites on Pinterest',
    url: 'https://in.pinterest.com/findmybitesapp',
  },
  {
    id: 'linkedin',
    name: 'LinkedIn',
    ariaLabel: 'Follow FindMyBites on LinkedIn',
    url: 'https://www.linkedin.com/company/findmybites',
  },
  {
    id: 'whatsapp',
    name: 'WhatsApp',
    ariaLabel: 'Chat with FindMyBites on WhatsApp',
    url: 'https://wa.me/917799874374?text=LIST',
    showInHeader: true,
  },
] as const;

export const FINDMYBITES_SOCIAL_SAME_AS_URLS: readonly string[] = FINDMYBITES_SOCIAL_LINKS.map(
  (item) => item.url
);
