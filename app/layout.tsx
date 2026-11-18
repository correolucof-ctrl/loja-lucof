import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Lucof | Loja de suplementos",
  description: "Catálogo Lucof de suplementos por segmento, conta, carrinho e pedidos.",
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR">
      <body className="antialiased">{children}</body>
    </html>
  );
}
