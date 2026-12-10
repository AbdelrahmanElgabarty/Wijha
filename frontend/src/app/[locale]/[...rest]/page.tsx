import { notFound } from 'next/navigation';

/** An address with no page: shows the site's own "Page not found" in the visitor's language, inside the layout. */
export default function UnknownPage() {
  notFound();
}
