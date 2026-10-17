/** Page body for routes whose feature is not built yet. */
export function PlaceholderPage({ title }: { title: string }) {
  return (
    <main className="mx-auto max-w-screen-md p-4">
      <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
      <p className="mt-2 text-neutral-400">Coming soon.</p>
    </main>
  );
}
