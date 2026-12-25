import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();

function readText(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function collectSourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...collectSourceFiles(full));
    } else if (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) {
      out.push(full);
    }
  }
  return out;
}

describe('Storefront, Theme Separation, 18+ Verification & Mobile Responsiveness', () => {
  it('enforces 18+ age verification modal, brand metadata, and viewport meta tag', () => {
    const indexHtml = readText('index.html');
    const metadata = JSON.parse(readText('metadata.json')) as {
      name: string;
      majorCapabilities?: string[];
    };
    const appTsx = readText('src/App.tsx');
    const ageGate = readText('src/components/AgeGateModal.tsx');

    assert.ok(indexHtml.includes('width=device-width, initial-scale=1.0'));
    assert.ok(indexHtml.includes('House of Keysha'));
    assert.equal(metadata.name, 'House of Keysha');
    assert.ok(metadata.majorCapabilities?.includes('MAJOR_CAPABILITY_SERVER_SIDE_GEMINI_API'));

    assert.ok(appTsx.includes('<AgeGateModal />'));
    assert.ok(ageGate.includes('role="dialog"'));
    assert.ok(ageGate.includes('aria-modal="true"'));
    assert.ok(ageGate.includes('18+'));
  });

  it('preserves Keysha gold, Becky pink, and Duo theme separation across gallery and storefront', () => {
    const appTsx = readText('src/App.tsx');
    const galleryTsx = readText('src/components/GallerySection.tsx');

    assert.ok(appTsx.includes('#e8b84b'), 'Keysha gold theme must be present');
    assert.ok(appTsx.includes('#f07eb0'), 'Becky pink theme must be present');
    assert.ok(
      appTsx.includes('Royal Duo: Keysha &amp; Becky') && appTsx.includes('Keysha & Becky Duo'),
      'Duo theme separation must be present'
    );
    assert.ok(galleryTsx.includes("id: 'keysha'"));
    assert.ok(galleryTsx.includes("id: 'becky'"));
    assert.ok(galleryTsx.includes("id: 'duo'"));
    assert.ok(galleryTsx.includes('loading="lazy"'));
    assert.ok(galleryTsx.includes('alt={item.alt}'));
  });

  it('includes mobile-responsive layouts, touch targets, and zero public /staff exposure', () => {
    const indexCss = readText('src/index.css');
    const appTsx = readText('src/App.tsx');
    const navbarTsx = readText('src/components/Navbar.tsx');
    const heroTsx = readText('src/components/HeroSection.tsx');
    const faqTsx = readText('src/components/FaqSection.tsx');

    assert.ok(indexCss.includes('overflow-x: hidden'));
    assert.ok(appTsx.includes('md:hidden'), 'Sticky mobile Book Now bar must be present');
    assert.ok(navbarTsx.includes('md:hidden'), 'Mobile navigation drawer must be present');
    assert.ok(heroTsx.includes('min-h-[44px]'), 'Hero primary CTA must preserve >=44px touch target');

    // Public components must never expose visible /staff hrefs
    for (const [name, content] of [
      ['Navbar.tsx', navbarTsx],
      ['HeroSection.tsx', heroTsx],
      ['FaqSection.tsx', faqTsx],
    ] as const) {
      assert.ok(!content.includes('href="/staff"'), `${name} must not expose public /staff link`);
      assert.ok(!content.includes('href="#/staff"'), `${name} must not expose public #/staff link`);
    }
  });

  it('enforces manual WhatsApp handoff only, zero alert/open calls, and clean asset directory', () => {
    const files = collectSourceFiles(path.join(ROOT, 'src'));
    for (const file of files) {
      const content = fs.readFileSync(file, 'utf8');
      const rel = path.relative(ROOT, file);
      assert.ok(!content.includes('window.alert('), `${rel} must not use window.alert`);
      assert.ok(!content.includes('window.open('), `${rel} must not use window.open`);
      assert.ok(
        !content.includes('graph.facebook.com') && !content.includes('api.twilio.com'),
        `${rel} must not implement automatic WhatsApp message sending`
      );
    }

    const bookingModal = readText('src/components/BookingModal.tsx');
    const staffConsole = readText('src/components/StaffConsole.tsx');
    assert.ok(bookingModal.includes('target="_blank"') && bookingModal.includes('rel="noopener noreferrer"'));
    assert.ok(staffConsole.includes('target="_blank"') && staffConsole.includes('rel="noopener noreferrer"'));

    // Verify unused legacy gallery JPGs were cleaned up and hero visual remains intact
    const imagesDir = path.join(ROOT, 'src', 'assets', 'images');
    const images = fs.readdirSync(imagesDir);
    assert.ok(
      images.includes('hero_dubai_penthouse_1795733888125.jpg'),
      'Hero image asset must remain intact'
    );
    assert.equal(
      images.filter((f) => f.startsWith('gallery_')).length,
      0,
      'Unused legacy gallery_*.jpg assets must be removed'
    );
    assert.ok(
      fs.existsSync(path.join(ROOT, 'public', 'favicon.ico')),
      'public/favicon.ico must remain intact'
    );
    assert.ok(
      !fs.existsSync(path.join(ROOT, 'favicon.ico')),
      'Duplicate root favicon.ico must be removed'
    );
  });

  it('uses the approved official WhatsApp and Telegram handoffs with no automatic messaging', () => {
    const catalog = readText('src/shared/catalog.ts');
    const appTsx = readText('src/App.tsx');

    assert.ok(catalog.includes("whatsappNumber: '97154783323'"));
    assert.ok(catalog.includes("whatsappUrl: 'https://wa.me/97154783323'"));
    assert.ok(catalog.includes("telegramHandle: '@keysha_zara'"));
    assert.ok(catalog.includes("telegramUrl: 'https://t.me/keysha_zara'"));
    assert.ok(appTsx.includes('BUSINESS_CONTACTS.whatsappUrl'));
    assert.ok(appTsx.includes('BUSINESS_CONTACTS.telegramUrl'));
    assert.ok(appTsx.includes('no message is sent automatically'));
    assert.ok(!appTsx.includes('graph.facebook.com'));
    assert.ok(!appTsx.includes('api.twilio.com'));
  });
});
