import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "MudaOS — Sistema Operacional Corporativo de IA",
  description:
    "Sistema Operacional de IA multi-empresa com Agentes Autônomos (LLMs gratuitas e pagas), Brain PMARIA no Google Drive, Apps, Fluxos, Biblioteca, Cofre e Auditoria.",
};

const THEME_INIT_SCRIPT = `try{var s=localStorage.getItem("color-scheme");if(s==="light"||s==="dark"){var m=document.querySelector('meta[name="color-scheme"]');if(m)m.setAttribute("content",s);}}catch(e){}`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <head>
        <meta name="color-scheme" content="light dark" />
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-dvh bg-[var(--os-bg)] text-[var(--os-fg)] antialiased selection:bg-emerald-500/30 selection:text-emerald-950">
        {children}
      </body>
    </html>
  );
}
