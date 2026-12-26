import { ScrollViewStyleReset, useServerDocumentContext } from 'expo-router/html';
import type { PropsWithChildren } from 'react';
import { webPath } from '@/utils/web-base';

export default function Root({ children }: PropsWithChildren) {
  const { htmlAttributes, bodyAttributes, headNodes, bodyNodes } = useServerDocumentContext();
  return (
    <html lang="en" {...htmlAttributes}>
      <head>
        <meta charSet="utf-8" />
        <title>Gzaap — Tbilisi Bus Times</title>
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        <meta name="description" content="Live departures, offline timetables and maps for the TTC buses, metro and cable cars you ride in Tbilisi." />
        <link rel="manifest" href={webPath('/manifest.webmanifest')} />
        <link rel="icon" type="image/svg+xml" href={webPath('/icons/icon.svg')} />
        <link rel="apple-touch-icon" href={webPath('/icons/apple-touch-icon.png')} />
        <meta name="theme-color" content="#F2F6F8" media="(prefers-color-scheme: light)" />
        <meta name="theme-color" content="#10171B" media="(prefers-color-scheme: dark)" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-title" content="Gzaap" />
        <ScrollViewStyleReset />
        {/* Chrome on Android takes a list as tall as the page for the page's own scrolling, hides its address bar with it
            and stretches the list alone: the tabs then hang where the bottom was. Under a parent that clips it never does. */}
        <style dangerouslySetInnerHTML={{ __html: '#root{overflow:hidden}' }} />
        {headNodes}
      </head>
      <body {...bodyAttributes}>
        {children}
        {bodyNodes}
      </body>
    </html>
  );
}
