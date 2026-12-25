import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  BRAND_CONFIG,
  EXTRAS,
  PACKAGES,
  SERVICES,
  STAFF_BOOKING_TEMPLATE_KEYS,
  STAFF_ENQUIRY_TEMPLATE_KEYS,
  buildStaffReplyTemplate,
  buildWhatsAppSummary,
  buildWhatsAppUrl,
  calculateQuote,
  checkSlotFit,
  encodeStoredPackageId,
  formatHostLabel,
  formatHostRoleLabel,
  formatTimeRange,
  generateBookingReference,
  getDubaiNow,
  getRequiredHours,
  parseStoredBookingMeta,
  resolveBookingHost,
  type BookingRequest,
  type DayAvailability,
} from '../src/shared/catalog.ts';

describe('Shared catalog invariants', () => {
  it('defines unique package, service, and extra IDs with valid hosts and positive prices', () => {
    const pkgIds = new Set(PACKAGES.map((p) => p.id));
    assert.equal(pkgIds.size, PACKAGES.length, 'Package IDs must be unique');

    for (const pkg of PACKAGES) {
      assert.ok(['keysha', 'becky', 'duo'].includes(pkg.host), `Invalid host on ${pkg.id}`);
      assert.ok(pkg.price > 0, `Package ${pkg.id} must have a positive price`);
      assert.ok(
        pkg.defaultHours >= 0.5 && pkg.defaultHours <= 8,
        `Package ${pkg.id} defaultHours out of range`
      );
      assert.ok(pkg.services.length > 0, `Package ${pkg.id} must list included services`);
    }

    const svcIds = new Set(SERVICES.map((s) => s.id));
    assert.equal(svcIds.size, SERVICES.length, 'Service IDs must be unique');
    assert.ok(SERVICES.some((s) => s.host === 'keysha'));
    assert.ok(SERVICES.some((s) => s.host === 'becky'));

    const extraIds = new Set(EXTRAS.map((e) => e.id));
    assert.equal(extraIds.size, EXTRAS.length, 'Extra IDs must be unique');
    for (const ex of EXTRAS) {
      assert.ok(ex.price > 0, `Extra ${ex.id} must have positive price`);
    }
  });
});

describe('Authoritative pricing, outcall, add-ons, and deposit calculation', () => {
  it('calculates exact fixed signature package rates for Keysha, Becky, and Duo', () => {
    const curated = calculateQuote({
      hours: 1,
      selectedServiceIds: [],
      selectedExtraIds: [],
      outcall: false,
      explicitPackageId: 'curated',
    });
    assert.equal(curated.totalAed, 1500);
    assert.equal(curated.matchedPackage?.id, 'curated');
    assert.equal(curated.depositRequired, false);
    assert.equal(curated.depositAed, 0);

    const beckyPet = calculateQuote({
      hours: 1,
      selectedServiceIds: [],
      selectedExtraIds: [],
      outcall: false,
      explicitPackageId: 'becky_pet',
    });
    assert.equal(beckyPet.totalAed, 1200);
    assert.equal(beckyPet.matchedPackage?.host, 'becky');

    const duo = calculateQuote({
      hours: 1.5,
      selectedServiceIds: [],
      selectedExtraIds: [],
      outcall: false,
      explicitPackageId: 'royal_duo',
    });
    assert.equal(duo.totalAed, 2700);
    assert.equal(duo.depositRequired, true);
    assert.equal(duo.depositAed, BRAND_CONFIG.deposit);
  });

  it('adds base hourly rate for extended package hours and scales shorter package hours', () => {
    const extended = calculateQuote({
      hours: 2.5,
      selectedServiceIds: [],
      selectedExtraIds: [],
      outcall: false,
      explicitPackageId: 'curated',
    });
    // 1500 (1h) + 1.5 * 1500 (2250) = 3750
    assert.equal(extended.totalAed, 3750);
    assert.equal(extended.depositRequired, true);
    assert.equal(extended.depositAed, 500);

    const scaled = calculateQuote({
      hours: 1,
      selectedServiceIds: [],
      selectedExtraIds: [],
      outcall: false,
      explicitPackageId: 'god',
    });
    // 3500 / 2 * 1 = 1750
    assert.equal(scaled.totalAed, 1750);
  });

  it('computes outcall fee (+200 AED) and valid add-ons accurately', () => {
    const withOutcallAndExtras = calculateQuote({
      hours: 1,
      selectedServiceIds: [],
      selectedExtraIds: ['outfit', 'duo_becky'],
      outcall: true,
      explicitPackageId: 'curated',
    });
    // 1500 + 150 + 1200 + 200 = 3050
    assert.equal(withOutcallAndExtras.totalAed, 3050);
    assert.equal(withOutcallAndExtras.extras.length, 2);
    assert.equal(withOutcallAndExtras.outcall, true);
  });

  it('enforces deposit threshold strictly at > 1 hour', () => {
    const halfHour = calculateQuote({
      hours: 0.5,
      selectedServiceIds: [],
      selectedExtraIds: [],
      outcall: false,
      explicitPackageId: 'taste',
    });
    assert.equal(halfHour.depositRequired, false);
    assert.equal(halfHour.depositAed, 0);

    const oneHour = calculateQuote({
      hours: 1,
      selectedServiceIds: [],
      selectedExtraIds: [],
      outcall: false,
      explicitPackageId: 'curated',
    });
    assert.equal(oneHour.depositRequired, false);
    assert.equal(oneHour.depositAed, 0);

    const ninetyMin = calculateQuote({
      hours: 1.5,
      selectedServiceIds: [],
      selectedExtraIds: [],
      outcall: false,
      explicitPackageId: 'doll',
    });
    assert.equal(ninetyMin.depositRequired, true);
    assert.equal(ninetyMin.depositAed, 500);
  });
});

describe('Host resolution & explicit persistence metadata', () => {
  it('resolves keysha, becky, and duo accurately across packages, services, and extras', () => {
    assert.equal(resolveBookingHost({ explicitPackageId: 'curated' }), 'keysha');
    assert.equal(resolveBookingHost({ explicitPackageId: 'becky_pet' }), 'becky');
    assert.equal(resolveBookingHost({ explicitPackageId: 'royal_duo' }), 'duo');
    assert.equal(
      resolveBookingHost({ explicitPackageId: 'curated', selectedExtraIds: ['duo_becky'] }),
      'duo'
    );
    assert.equal(
      resolveBookingHost({ selectedServiceIds: ['collar', 'deep'] }),
      'duo'
    );
    assert.equal(resolveBookingHost({ selectedServiceIds: ['deep'] }), 'becky');
    assert.equal(resolveBookingHost({ selectedServiceIds: ['collar'] }), 'keysha');
  });

  it('round-trips encoded storedPackageId for bookings and enquiries without losing host', () => {
    const customBecky = encodeStoredPackageId({
      packageId: null,
      host: 'becky',
      recordType: 'booking',
    });
    assert.equal(customBecky, 'custom:becky');
    const parsedBecky = parseStoredBookingMeta({ packageId: customBecky });
    assert.deepEqual(parsedBecky, { host: 'becky', recordType: 'booking', packageId: null });

    const duoEnquiry = encodeStoredPackageId({
      packageId: null,
      host: 'duo',
      recordType: 'enquiry',
    });
    assert.equal(duoEnquiry, 'enquiry:duo');
    const parsedEnquiry = parseStoredBookingMeta({ packageId: duoEnquiry });
    assert.deepEqual(parsedEnquiry, { host: 'duo', recordType: 'enquiry', packageId: null });
  });
});

describe('Availability & overlapping booking prevention', () => {
  it('calculates required hour blocks and prevents overlaps with pending, confirmed, or blocked slots', () => {
    assert.deepEqual(getRequiredHours(14, 0.5), [14]);
    assert.deepEqual(getRequiredHours(14, 1.5), [14, 15]);
    assert.deepEqual(getRequiredHours(14, 3), [14, 15, 16]);

    const daySlots: DayAvailability = {
      '12': 'available',
      '13': 'available',
      '14': 'available',
      '15': 'available',
      '16': 'pending',
      '17': 'confirmed',
      '18': 'blocked',
      '19': 'available',
      '20': 'available',
      '21': 'available',
      '22': 'available',
      '23': 'available',
    };

    assert.equal(checkSlotFit(daySlots, 14, 2).available, true);
    assert.equal(checkSlotFit(daySlots, 14, 3).available, false);
    assert.equal(checkSlotFit(daySlots, 16, 1).available, false);
    assert.equal(checkSlotFit(daySlots, 17, 1).available, false);
    assert.equal(checkSlotFit(daySlots, 18, 1).available, false);
    // Past 24:00 closing
    assert.equal(checkSlotFit(daySlots, 22, 3).available, false);
    assert.equal(checkSlotFit(daySlots, 23, 1).available, true);
  });
});

describe('WhatsApp summary and URL generation', () => {
  it('generates formatted booking summary and encoded wa.me URL with synthetic booking details', () => {
    const syntheticBooking: BookingRequest = {
      ref: 'HOK-TEST99',
      createdAt: '2026-06-01T10:00:00.000Z',
      updatedAt: '2026-06-01T10:00:00.000Z',
      status: 'new',
      recordType: 'booking',
      host: 'duo',
      depositPaid: false,
      name: 'Synthetic Client',
      phone: '+971 50 000 0000',
      slotDate: '2026-06-15',
      slotStartHour: 19,
      hours: 1.5,
      packageId: 'duo',
      packageName: 'Royal Duo: Keysha & Becky',
      services: ['Collar & leash', 'Deep throat'],
      extras: ['Custom Lingerie / Outfit'],
      outcall: true,
      totalAed: 3600,
      note: 'Synthetic test note',
      staffNotes: '',
    };

    const summary = buildWhatsAppSummary(syntheticBooking);
    assert.ok(summary.includes('Reference: HOK-TEST99'));
    assert.ok(summary.includes(`Host: ${formatHostLabel('duo')}`));
    assert.ok(summary.includes('Synthetic Client (+971 50 000 0000)'));
    assert.ok(summary.includes('Royal Duo: Keysha & Becky (1.5 hr)'));
    assert.ok(summary.includes(formatTimeRange(19, 1.5)));
    assert.ok(summary.includes('Total: 3,600 AED'));
    assert.ok(summary.includes('500 AED deposit'));

    const url = buildWhatsAppUrl('+971 50 123 4567', summary);
    assert.ok(url.startsWith('https://wa.me/971501234567?text='));
    const decoded = decodeURIComponent(url.split('?text=')[1]);
    assert.equal(decoded, summary);

    const fallbackUrl = buildWhatsAppUrl('', summary);
    assert.ok(fallbackUrl.startsWith('https://wa.me/?text='));

    const ref = generateBookingReference();
    assert.match(ref, /^HOK-[A-Z0-9]{6}$/);
  });

  it('generates clean enquiry WhatsApp summary without booking totals or deposit language', () => {
    const syntheticEnquiry: BookingRequest = {
      ref: 'HOK-ENQ123',
      createdAt: '2026-06-01T10:00:00.000Z',
      updatedAt: '2026-06-01T10:00:00.000Z',
      status: 'new',
      recordType: 'enquiry',
      host: 'becky',
      depositPaid: false,
      name: 'Synthetic Guest',
      phone: '+971 50 111 2222',
      slotDate: 'Flexible',
      slotStartHour: null,
      hours: 1,
      packageId: null,
      packageName: 'General Enquiry',
      services: [],
      extras: [],
      outcall: false,
      totalAed: 0,
      note: 'Asking about availability next week.',
      staffNotes: '',
    };

    const summary = buildWhatsAppSummary(syntheticEnquiry);
    assert.ok(summary.includes('Private Enquiry'));
    assert.ok(summary.includes('Host: Becky'));
    assert.ok(!summary.includes('Total:'));
    assert.ok(!summary.includes('deposit'));
  });

  it('builds host-aware staff WhatsApp templates accurately for bookings and enquiries', () => {
    const booking: BookingRequest = {
      ref: 'HOK-BOOK42',
      createdAt: '2026-06-01T10:00:00.000Z',
      updatedAt: '2026-06-01T10:00:00.000Z',
      status: 'new',
      recordType: 'booking',
      host: 'duo',
      depositPaid: false,
      name: 'Synthetic VIP',
      phone: '+971 50 333 4444',
      slotDate: '2026-06-20',
      slotStartHour: 18,
      hours: 1.5,
      packageId: 'royal_duo',
      packageName: 'Royal Duo: Keysha & Becky',
      services: ['Collar & leash', 'Blowjob'],
      extras: [],
      outcall: false,
      totalAed: 2700,
      note: '',
      staffNotes: '',
    };

    assert.deepEqual(STAFF_BOOKING_TEMPLATE_KEYS, ['Confirm', 'Deposit', 'Upsell', 'Cancel']);
    assert.deepEqual(STAFF_ENQUIRY_TEMPLATE_KEYS, ['Enquiry', 'Cancel']);

    const confirmMsg = buildStaffReplyTemplate('Confirm', booking);
    assert.ok(confirmMsg.includes('HOK-BOOK42'));
    assert.ok(confirmMsg.includes('Mistress Keysha & Becky (Duo)'));
    assert.ok(confirmMsg.includes('2,700 AED'));
    assert.ok(confirmMsg.includes('500 AED deposit'));

    const upsellMsg = buildStaffReplyTemplate('Upsell', booking);
    assert.ok(upsellMsg.includes('4,200 AED'));

    const enquiry: BookingRequest = {
      ...booking,
      ref: 'HOK-ENQ42',
      recordType: 'enquiry',
      host: 'becky',
      slotDate: 'Flexible',
      slotStartHour: null,
      hours: 1,
      packageId: null,
      packageName: 'General Enquiry',
      totalAed: 0,
    };

    const enquiryMsg = buildStaffReplyTemplate('Enquiry', enquiry);
    assert.ok(enquiryMsg.includes('HOK-ENQ42'));
    assert.ok(enquiryMsg.includes('Becky'));
    assert.ok(!/\b0 AED\b/.test(enquiryMsg));
    assert.ok(!enquiryMsg.includes('1 hr'));

    // Even if Confirm is invoked on an enquiry record, it safely produces enquiry copy without 0 AED
    const safeFallback = buildStaffReplyTemplate('Confirm', enquiry);
    assert.ok(!/\b0 AED\b/.test(safeFallback));
  });
});

describe('Dubai GST clock, host role labels, and custom quote matching', () => {
  it('computes UTC+4 Gulf Standard Time date and hour including midnight rollover', () => {
    // 2026-06-10T21:30:00Z -> 2026-06-11 01:30 GST
    const rollover = getDubaiNow(new Date('2026-06-10T21:30:00.000Z'));
    assert.equal(rollover.dateKey, '2026-06-11');
    assert.equal(rollover.hour, 1);

    // 2026-06-10T10:00:00Z -> 2026-06-10 14:00 GST
    const afternoon = getDubaiNow(new Date('2026-06-10T10:00:00.000Z'));
    assert.equal(afternoon.dateKey, '2026-06-10');
    assert.equal(afternoon.hour, 14);
  });

  it('formats host role labels consistently and calculates pure custom hourly rates', () => {
    assert.equal(formatHostRoleLabel('keysha'), 'Mistress Keysha · Solo Session');
    assert.equal(formatHostRoleLabel('becky'), 'Becky · Solo Session');
    assert.equal(formatHostRoleLabel('duo'), 'Mistress Keysha & Becky (Duo)');

    const customNoMatch = calculateQuote({
      hours: 2,
      selectedServiceIds: ['collar', 'deep', 'filmed_muse'],
      selectedExtraIds: ['script'],
      outcall: false,
      explicitPackageId: null,
    });
    // No single package contains all 3 -> baseHourly (1500 * 2) + script (200) = 3200
    assert.equal(customNoMatch.matchedPackage, null);
    assert.equal(customNoMatch.totalAed, 3200);
    assert.equal(customNoMatch.depositRequired, true);
  });
});
