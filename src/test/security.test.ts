import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import vercelConfigRaw from '../../vercel.json?raw'
import schemaSql from '../../supabase/schema.sql?raw'
import { isTrustedStripeCheckoutUrl } from '../services/billingStore'
import { MAX_SAFE_PARSE_ROWS, parseRows } from '../schemas/supabaseSchemas'
import { toYoutubeEmbedUrl } from '../utils/urlUtils'

describe('Security Hardening — URL & Embed Sanitization (toYoutubeEmbedUrl)', () => {
  it('blocks dangerous URI schemes (javascript:, data:, vbscript:, file:)', () => {
    expect(toYoutubeEmbedUrl('javascript:alert(1)')).toBeNull()
    expect(toYoutubeEmbedUrl('JAVASCRIPT:alert(document.cookie)')).toBeNull()
    expect(toYoutubeEmbedUrl('data:text/html,<script>alert(1)</script>')).toBeNull()
    expect(toYoutubeEmbedUrl('vbscript:msgbox(1)')).toBeNull()
    expect(toYoutubeEmbedUrl('file:///etc/passwd')).toBeNull()
  })

  it('blocks protocol-relative and backslash open-redirect/embed tricks', () => {
    expect(toYoutubeEmbedUrl('//evil.example.com/embed/abc')).toBeNull()
    expect(toYoutubeEmbedUrl('/\\evil.example.com/video.mp4')).toBeNull()
    expect(toYoutubeEmbedUrl('/arbitrary-route-not-media')).toBeNull()
  })

  it('blocks insecure cleartext HTTP URLs and arbitrary third-party iframe domains', () => {
    expect(toYoutubeEmbedUrl('http://cdn.example.com/video.mp4')).toBeNull()
    expect(toYoutubeEmbedUrl('https://evil-phishing.example.com/login')).toBeNull()
    expect(toYoutubeEmbedUrl('https://youtube.com.evil.example.com/watch?v=dQw4w9WgXcQ')).toBeNull()
  })

  it('allows trusted YouTube, Vimeo, HTTPS direct media files, and safe local media paths', () => {
    expect(toYoutubeEmbedUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toBe(
      'https://www.youtube.com/embed/dQw4w9WgXcQ?rel=0',
    )
    expect(toYoutubeEmbedUrl('https://youtu.be/dQw4w9WgXcQ')).toBe(
      'https://www.youtube.com/embed/dQw4w9WgXcQ?rel=0',
    )
    expect(toYoutubeEmbedUrl('https://www.youtube.com/shorts/hlV6f0kHmeo')).toBe(
      'https://www.youtube.com/embed/hlV6f0kHmeo?rel=0',
    )
    expect(toYoutubeEmbedUrl('https://vimeo.com/123456789')).toBe(
      'https://player.vimeo.com/video/123456789',
    )
    expect(
      toYoutubeEmbedUrl(
        'https://raw.githubusercontent.com/hasaneyldrm/exercises-dataset/main/videos/0001-2gPfomN.gif',
      ),
    ).toBe('https://raw.githubusercontent.com/hasaneyldrm/exercises-dataset/main/videos/0001-2gPfomN.gif')
    expect(toYoutubeEmbedUrl('/local-demo/supino.mp4')).toBe('/local-demo/supino.mp4')
  })
})

describe('Security Hardening — Stripe Checkout Redirect Trust', () => {
  it('accepts only official HTTPS Stripe checkout and billing hosts', () => {
    expect(isTrustedStripeCheckoutUrl('https://checkout.stripe.com/c/pay/cs_test_123')).toBe(true)
    expect(isTrustedStripeCheckoutUrl('https://billing.stripe.com/p/session/test_123')).toBe(true)
  })

  it('rejects non-HTTPS, lookalike subdomains, and non-Stripe origins', () => {
    expect(isTrustedStripeCheckoutUrl('http://checkout.stripe.com/c/pay/cs_test_123')).toBe(false)
    expect(isTrustedStripeCheckoutUrl('https://checkout.stripe.com.evil.com/pay')).toBe(false)
    expect(isTrustedStripeCheckoutUrl('https://evil.com/?next=checkout.stripe.com')).toBe(false)
    expect(isTrustedStripeCheckoutUrl('javascript:alert(1)')).toBe(false)
  })
})

describe('Security Hardening — Bounded Collection Parsing (DoS Mitigation)', () => {
  it('caps oversized row arrays at MAX_SAFE_PARSE_ROWS', () => {
    const rowSchema = z.object({ id: z.number() })
    const oversized = Array.from({ length: MAX_SAFE_PARSE_ROWS + 250 }, (_, index) => ({ id: index }))
    const parsed = parseRows(rowSchema, oversized)

    expect(parsed).toHaveLength(MAX_SAFE_PARSE_ROWS)
    expect(parsed[0]?.id).toBe(0)
    expect(parsed[MAX_SAFE_PARSE_ROWS - 1]?.id).toBe(MAX_SAFE_PARSE_ROWS - 1)
  })
})

describe('Security Hardening — Infrastructure & Database Policies Regression', () => {
  it('enforces CSP, X-Frame-Options, nosniff, and Referrer-Policy in vercel.json', () => {
    const vercelConfig = JSON.parse(vercelConfigRaw) as {
      headers?: Array<{ headers?: Array<{ key: string; value: string }> }>
    }
    const headerEntries = vercelConfig.headers?.[0]?.headers ?? []
    const headerMap = new Map(headerEntries.map((entry) => [entry.key, entry.value]))

    expect(headerMap.get('X-Content-Type-Options')).toBe('nosniff')
    expect(headerMap.get('X-Frame-Options')).toBe('DENY')
    expect(headerMap.get('Referrer-Policy')).toBe('strict-origin-when-cross-origin')
    expect(headerMap.get('Content-Security-Policy')).toContain("frame-ancestors 'none'")
    expect(headerMap.get('Content-Security-Policy')).toContain("object-src 'none'")
  })

  it('includes billing column protection, plan student cap, CSPRNG share_code, and claim rate-limiting in schema.sql', () => {
    expect(schemaSql).toContain('protect_trainer_profile_billing_columns')
    expect(schemaSql).toContain('enforce_student_plan_limit')
    expect(schemaSql).toContain('gen_random_bytes(6)')
    expect(schemaSql).toContain('student_claim_attempts')
    expect(schemaSql).toContain('rate_limit_exceeded')
  })
})
