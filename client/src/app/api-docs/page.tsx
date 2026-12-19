"use client";

import Link from "next/link";
import Script from "next/script";
import { useCallback, useState } from "react";

interface SwaggerUiInstance { destroy(): void; }
interface SwaggerUiFactory {
  (options: { url: string; dom_id: string; withCredentials: boolean; deepLinking: boolean; persistAuthorization: boolean }): SwaggerUiInstance;
}

declare global { interface Window { SwaggerUIBundle?: SwaggerUiFactory; } }

const apiBase = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api").replace(/\/$/, "");

export default function ApiDocsPage() {
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const renderSwagger = useCallback(() => {
    const factory = window.SwaggerUIBundle;
    if (!factory) { setFailed(true); return; }
    factory({ url: `${apiBase}/docs/openapi.json`, dom_id: "swagger-ui", withCredentials: true, deepLinking: true, persistAuthorization: false });
    setReady(true);
  }, []);

  return <main className="api-docs-page">
    <header><Link href="/" className="brand-lockup"><span className="brand-mark">M</span><span><strong>Mission</strong><small>SUSTAINABILITY</small></span></Link><nav><Link href="/login">Sign in</Link><a href={`${apiBase}/docs/openapi.json`}>OpenAPI JSON</a></nav></header>
    <section className="api-docs-intro"><span className="public-overline">DEVELOPER REFERENCE</span><h1>API documentation</h1><p>Explore the API contract and try requests from this browser. Staff operations require a signed-in account, and state-changing requests require the CSRF token returned by login.</p>{!ready && !failed && <p role="status">Loading interactive API explorer…</p>}{failed && <p role="alert">The interactive explorer could not load. The machine-readable OpenAPI document is available from the OpenAPI JSON link above.</p>}</section>
    <div id="swagger-ui" />
    <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/swagger-ui-dist@5.18.2/swagger-ui.css" />
    <Script src="https://cdn.jsdelivr.net/npm/swagger-ui-dist@5.18.2/swagger-ui-bundle.js" strategy="afterInteractive" onReady={renderSwagger} onError={() => setFailed(true)} />
  </main>;
}
