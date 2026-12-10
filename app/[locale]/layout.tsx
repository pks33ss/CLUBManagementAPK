// frontend-web/app/[locale]/layout.tsx
import { Inter } from 'next/font/google'
import type { Metadata, Viewport } from 'next'
import { NextIntlClientProvider } from 'next-intl'
import { getMessages } from 'next-intl/server'
import { ClientLayout } from '../client-layout'
import { ActiveTeamProvider } from '@/lib/ActiveTeamContext'
import { PermissionsProvider } from '@/lib/permissions/permissions-provider'
import { Providers } from '../providers'
import SessionBridge from '@/components/session/SessionBridge'

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
})

export const metadata: Metadata = {
  title: 'JoinSport - Gestión Deportiva',
  description: 'Gestiona tus clubes, equipos, entrenamientos y asistencias',
  manifest: '/manifest.json',
  icons: {
    icon: [
      { url: '/logo-mark-square.png', sizes: '192x192', type: 'image/png' },
      { url: '/logo-mark-square.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: '/logo-mark-square.png',
  },
}

export const viewport: Viewport = {
  themeColor: '#00E676',
  width: 'device-width',
  initialScale: 1,
}

export default async function LocaleLayout({
  children,
  params,
}: {
  children: React.ReactNode
  params: Promise<{ locale: string }>
}) {
  const { locale } = await params
  const messages = await getMessages()

  return (
    <div className={`${inter.variable} font-sans`}>
      <NextIntlClientProvider messages={messages}>
        <SessionBridge />
        <Providers>
          <ActiveTeamProvider>
            <PermissionsProvider>
              <ClientLayout>{children}</ClientLayout>
            </PermissionsProvider>
          </ActiveTeamProvider>
        </Providers>
      </NextIntlClientProvider>
    </div>
  )
}