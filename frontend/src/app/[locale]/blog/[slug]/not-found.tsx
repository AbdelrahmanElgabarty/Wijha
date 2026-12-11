import type { Metadata } from 'next';
import { pageMetadata } from '@/i18n/metadata';
import { PostNotFound } from './NotFoundBody';

export async function generateMetadata(): Promise<Metadata> {
  return { ...(await pageMetadata(undefined, 'postNotFoundBlog')), robots: { index: false } };
}

// The text is in a client file: a server one would read the request for the language.
export default PostNotFound;
