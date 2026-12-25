import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = process.cwd();
const liveRules = fs.readFileSync(path.join(ROOT, 'firestore.rules'), 'utf8');
const stagedRules = fs.readFileSync(path.join(ROOT, 'docs', 'staged_firestore.rules'), 'utf8');
const blueprint = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'firebase-blueprint.json'), 'utf8')
) as {
  entities: Record<string, { required: string[] }>;
  firestore: Record<string, unknown>;
};

describe('Firestore Security Rules & Schema Integrity', () => {
  it('enforces global default-deny and verified staff RBAC in both live and staged rules', () => {
    for (const [label, src] of [
      ['firestore.rules', liveRules],
      ['docs/staged_firestore.rules', stagedRules],
    ] as const) {
      assert.ok(src.includes("rules_version = '2';"), `${label} must declare rules_version 2`);
      assert.match(
        src,
        /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;\s*\}/,
        `${label} must include global default-deny`
      );
      assert.ok(
        src.includes('request.auth.token.email_verified == true'),
        `${label} must require verified email`
      );
      assert.ok(
        src.includes("request.auth.token.email == 'zarathebosslady18@gmail.com'"),
        `${label} must preserve bootstrap admin email`
      );
      assert.ok(
        src.includes('exists(/databases/$(database)/documents/staff/$(request.auth.uid))'),
        `${label} must verify staff collection membership`
      );
    }
  });

  it('strictly isolates client PII on /bookings from public read, list, update, and delete', () => {
    for (const [label, src] of [
      ['firestore.rules', liveRules],
      ['docs/staged_firestore.rules', stagedRules],
    ] as const) {
      assert.match(
        src,
        /match \/bookings\/\{bookingRef\}[\s\S]*allow get: if isValidId\(bookingRef\) && isStaff\(\);/,
        `${label} must restrict bookings get to staff`
      );
      assert.match(
        src,
        /match \/bookings\/\{bookingRef\}[\s\S]*allow list: if isStaff\(\);/,
        `${label} must restrict bookings list to staff`
      );
      assert.match(
        src,
        /match \/bookings\/\{bookingRef\}[\s\S]*allow delete: if isValidId\(bookingRef\) && isStaff\(\);/,
        `${label} must restrict bookings delete to staff`
      );
    }

    // Staged target rules must completely revoke direct browser booking creates
    assert.match(
      stagedRules,
      /match \/bookings\/\{bookingRef\}[\s\S]*allow create: if false;/,
      'staged_firestore.rules must revoke direct browser booking creation'
    );
    assert.ok(
      stagedRules.includes("data.host in ['keysha', 'becky', 'duo']"),
      'staged_firestore.rules must enforce explicit top-level host allowlist'
    );
    assert.ok(
      stagedRules.includes("data.recordType in ['booking', 'enquiry']"),
      'staged_firestore.rules must enforce explicit top-level recordType allowlist'
    );
  });

  it('bounds public availability queries, protects settings/public, and locks staff writes to bootstrap admin', () => {
    for (const [label, src] of [
      ['firestore.rules', liveRules],
      ['docs/staged_firestore.rules', stagedRules],
    ] as const) {
      assert.ok(
        src.includes('allow list: if request.query.limit != null && request.query.limit <= 400;'),
        `${label} must bound availability_slots list queries to 400`
      );
      assert.ok(
        src.includes("slotId == data.date + '_' + string(data.hour)"),
        `${label} must bind slotId to date_hour`
      );
      assert.match(
        src,
        /match \/settings\/\{settingId\}[\s\S]*allow get: if settingId == 'public';[\s\S]*allow list: if false;[\s\S]*allow delete: if false;/,
        `${label} must lock settings collection to public get + staff update only`
      );
      assert.match(
        src,
        /match \/staff\/\{uid\}[\s\S]*allow create:[\s\S]*isBootstrapAdmin\(\)[\s\S]*allow delete: if isValidId\(uid\) && isBootstrapAdmin\(\);/,
        `${label} must restrict staff mutations to bootstrap admin`
      );
    }

    // Staged rules strip bookingRef from public availability_slots
    assert.ok(
      stagedRules.includes("data.keys().hasOnly(['date', 'hour', 'state', 'updatedAt'])"),
      'staged_firestore.rules must remove bookingRef from public availability_slots'
    );
  });

  it('aligns firebase-blueprint.json entities with the 4 Firestore collections and passes ESLint security rules', () => {
    assert.deepEqual(Object.keys(blueprint.firestore).sort(), [
      '/availability_slots/{slotId}',
      '/bookings/{bookingRef}',
      '/settings/{settingId}',
      '/staff/{uid}',
    ]);
    assert.equal(blueprint.entities.Booking.required.length, 18);
    assert.equal(blueprint.entities.AvailabilitySlot.required.length, 5);
    assert.equal(blueprint.entities.PublicSettings.required.length, 3);
    assert.equal(blueprint.entities.StaffMember.required.length, 4);

    // Run @firebase/eslint-plugin-security-rules against both rule files
    const output = execFileSync(
      'npx',
      ['eslint', 'firestore.rules', 'docs/staged_firestore.rules'],
      { cwd: ROOT, encoding: 'utf8' }
    );
    assert.equal(output.trim(), '', 'ESLint security rules check should produce zero warnings/errors');
  });
});
