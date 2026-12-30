export interface GalleryProject {
  name: string;
  /** One sentence. */
  text: string;
  link: string;
  author: string;
  /** Where the code is, if it is open. */
  source?: string;
  /** `public/gallery/<picture>.webp`, 1280 by 800. */
  picture: string;
  pictureDescription: string;
}

/** Projects of other people. A new one comes at the end, after its form in the issues was checked: it runs, and its owner agrees. */
export const GALLERY: GalleryProject[] = [];
