import { describe, expect, it } from 'vitest';
import { activeTab } from '@/components/member/BottomNav';

describe('activeTab', () => {
  it('maps pages to their tab', () => {
    expect(activeTab('/m/')).toBe('/m/');
    expect(activeTab('/m/workout/')).toBe('/m/workout/');
    expect(activeTab('/m/plan/')).toBe('/m/workout/');
    expect(activeTab('/m/lifts/')).toBe('/m/progress/');
    expect(activeTab('/m/membership/')).toBe('/m/profile/');
    expect(activeTab('/m/inbox/')).toBe('/m/');
  });
});
