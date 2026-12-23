"use client";

import { ErrorScreen } from "@/components/ui/error-screen";

export default function GlobalError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <title>Haven &mdash; Error</title>
      </head>
      <body style={{ margin: 0 }}>
        <ErrorScreen error={error} retry={retry} />
      </body>
    </html>
  );
}
