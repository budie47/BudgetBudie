import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col items-center justify-center gap-4 px-4 text-center">
      <h1 className="text-2xl font-bold">Page not found</h1>
      <p className="text-muted">It may have been deleted, or the link is wrong.</p>
      <Link href="/" className="btn-primary">
        Go to Home
      </Link>
    </main>
  );
}
