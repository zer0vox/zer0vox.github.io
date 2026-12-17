// The public project token is optional so local development and deployments
// without an analytics project do not load the SDK or send requests.
const token = import.meta.env.VITE_POSTHOG_KEY
const host = import.meta.env.VITE_POSTHOG_HOST || 'https://us.i.posthog.com'
let client
let lastPath

export function trackPageview(pathname) {
  if (!import.meta.env.PROD || !token || pathname === lastPath) return
  lastPath = pathname
  client ??= import('posthog-js').then(({ default: posthog }) => {
    posthog.init(token, {
      api_host: host,
      capture_pageview: false,
      capture_pageleave: false,
      autocapture: false,
      disable_session_recording: true,
      disable_surveys: true,
      advanced_disable_feature_flags: true,
      person_profiles: 'identified_only',
    })
    return posthog
  }).catch(() => {
    client = undefined
    lastPath = undefined
  })
  client.then((posthog) => posthog?.capture('$pageview', {
    $current_url: `${window.location.origin}${pathname}`,
    $pathname: pathname,
  }))
}
