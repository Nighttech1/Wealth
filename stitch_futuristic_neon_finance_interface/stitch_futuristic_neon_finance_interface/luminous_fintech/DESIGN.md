---
name: Luminous Fintech
colors:
  surface: '#10131a'
  surface-dim: '#10131a'
  surface-bright: '#363940'
  surface-container-lowest: '#0b0e14'
  surface-container-low: '#191c22'
  surface-container: '#1d2026'
  surface-container-high: '#272a31'
  surface-container-highest: '#32353c'
  on-surface: '#e1e2eb'
  on-surface-variant: '#b9cacb'
  inverse-surface: '#e1e2eb'
  inverse-on-surface: '#2e3037'
  outline: '#849495'
  outline-variant: '#3b494b'
  surface-tint: '#00dbe9'
  primary: '#dbfcff'
  on-primary: '#00363a'
  primary-container: '#00f0ff'
  on-primary-container: '#006970'
  inverse-primary: '#006970'
  secondary: '#d7ffc5'
  on-secondary: '#053900'
  secondary-container: '#2ff801'
  on-secondary-container: '#0f6d00'
  tertiary: '#fff3f9'
  on-tertiary: '#5b005b'
  tertiary-container: '#ffc9f4'
  on-tertiary-container: '#a900a9'
  error: '#ffb4ab'
  on-error: '#690005'
  error-container: '#93000a'
  on-error-container: '#ffdad6'
  primary-fixed: '#7df4ff'
  primary-fixed-dim: '#00dbe9'
  on-primary-fixed: '#002022'
  on-primary-fixed-variant: '#004f54'
  secondary-fixed: '#79ff5b'
  secondary-fixed-dim: '#2ae500'
  on-secondary-fixed: '#022100'
  on-secondary-fixed-variant: '#095300'
  tertiary-fixed: '#ffd7f5'
  tertiary-fixed-dim: '#ffabf3'
  on-tertiary-fixed: '#380038'
  on-tertiary-fixed-variant: '#810081'
  background: '#10131a'
  on-background: '#e1e2eb'
  surface-variant: '#32353c'
typography:
  display-lg:
    fontFamily: Sora
    fontSize: 48px
    fontWeight: '700'
    lineHeight: 56px
    letterSpacing: -0.02em
  headline-lg:
    fontFamily: Sora
    fontSize: 32px
    fontWeight: '600'
    lineHeight: 40px
  headline-lg-mobile:
    fontFamily: Sora
    fontSize: 24px
    fontWeight: '600'
    lineHeight: 32px
  body-md:
    fontFamily: Hanken Grotesk
    fontSize: 16px
    fontWeight: '400'
    lineHeight: 24px
  label-mono:
    fontFamily: JetBrains Mono
    fontSize: 12px
    fontWeight: '500'
    lineHeight: 16px
    letterSpacing: 0.05em
rounded:
  sm: 0.125rem
  DEFAULT: 0.25rem
  md: 0.375rem
  lg: 0.5rem
  xl: 0.75rem
  full: 9999px
spacing:
  unit: 4px
  gutter: 24px
  margin-mobile: 16px
  margin-desktop: 40px
  container-max: 1440px
---

## Brand & Style

This design system is built for a futuristic, high-stakes financial environment. It targets a sophisticated audience of data-driven investors and tech enthusiasts who value speed, precision, and immersive analytical experiences.

The style is a synthesis of **Glassmorphism** and **Futurism**. It utilizes deep layers of transparency, background blurs, and neon "light-leaks" to create a sense of three-dimensional space within a digital screen. Visuals are grounded in low-poly geometric forms and crystal-like structures, evoking a high-tech "command center" atmosphere. The emotional response should be one of empowerment, technical superiority, and refined modernism.

## Colors

The palette is anchored by a deep indigo-blue base, providing a high-contrast canvas for luminous accents.

- **Base:** `#0B0E14` (Deep Indigo) serves as the primary surface color.
- **Electric Blue & Cyan:** Used for primary actions and safe financial data indicators.
- **Neon Green:** Reserved for "positive growth," "active status," and success metrics.
- **Magenta:** Utilized for high-alert notifications, "negative growth," or contrasting data sets.
- **Typography:** Headlines and primary labels use a luminous Teal-White (`#CCF8FF`) to reduce eye strain while maintaining a glow effect.

## Typography

The typography strategy balances geometric modernism with technical utility. 

- **Sora** provides a bold, wide-set geometric feel for headlines, reinforcing the futuristic aesthetic.
- **Hanken Grotesk** is used for body text to ensure readability within dense data environments.
- **JetBrains Mono** is employed for numerical data, tickers, and labels to evoke a technical, "coded" feeling.

All text should maintain a slight "glow" in its styling (low-spread text-shadow in CSS) to appear as if it is emitted from the screen rather than printed on it.

## Layout & Spacing

This design system uses a **Fluid Grid** model with high density for data-rich screens.

- **Grid:** A 12-column system on desktop, 8-column on tablet, and 4-column on mobile.
- **Rhythm:** An 8px linear scale (using a 4px base unit) governs all padding and margins.
- **Density:** Elements are packed tightly to allow for comprehensive data visualization. Large gaps are replaced by subtle glass dividers rather than empty space to maintain the "immersive interface" feel.

## Elevation & Depth

Hierarchy is defined through **Glassmorphism** and light intensity rather than traditional shadows.

- **Background:** The base indigo layer.
- **Surface (Low Elevation):** Semi-transparent (10-15% opacity) versions of the accent colors with a 20px background blur.
- **Surface (High Elevation):** 25% opacity with a subtle 1px inner-glow border to define edges.
- **Glow Effects:** Use "Drop Shadows" with 0 offset and large blur radii (15-40px) using the accent colors to signify active or high-priority elements.

## Shapes

The shape language is "Soft-Tech." 

- **Corner Radii:** We use a modest 0.25rem (`4px`) radius for primary containers and buttons to keep the look sharp and professional. 
- **Polygonal Accents:** Use 45-degree chamfered corners for "crystal" data elements or decorative corner accents on containers to emphasize the high-tech, low-poly aesthetic.

## Components

- **Buttons:** Ghost-style buttons with 1px solid cyan/blue borders. On hover, the button should fill with a semi-transparent gradient and emit an outer glow.
- **Data Cards:** Frosted glass panels with a subtle teal top-border. Background blurs are essential to separate the card from moving background data visualizations.
- **Inputs:** Underline-only or subtle-border styles. The focus state should trigger a neon green underline and a "pulse" glow effect.
- **Chips/Status:** Use monochromatic pills with high-saturation icons. Success status uses neon green text on a dark, low-opacity green background.
- **Charts:** All visualizations must use gradients. Line charts should have a "glow" trail. Bar charts should use 3D-effect cylinders or low-poly prisms rather than flat rectangles.
- **Gauges:** Circular rings with "trailing" light effects to show progress or percentages.