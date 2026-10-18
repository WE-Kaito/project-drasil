import { PageBar } from './PageBar';

/** Page bar + body for routes whose feature is not built yet. */
export function PlaceholderPage({ title }: { title: string }) {
  return (
    <>
      <PageBar title={title} />
      <main className="mx-auto max-w-screen-md p-4">
        <p className="text-neutral-400">Coming soon.</p>
      </main>
    </>
  );
}
