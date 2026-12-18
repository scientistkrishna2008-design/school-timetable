import { describe, expect, it } from 'vitest';
import { createDefaultSchoolConfig } from './defaultSchoolData.js';
import {
  configToSheetRanges,
  extractSpreadsheetId,
  sheetRangesToConfig,
} from './sheetsMapper.js';
import { generateTimetable } from './solver.js';

describe('Google Sheets Mapper', () => {
  it('extracts spreadsheet ID from full URLs and raw IDs', () => {
    expect(
      extractSpreadsheetId('https://docs.google.com/spreadsheets/d/1AbC_xYz-123/edit#gid=0')
    ).toBe('1AbC_xYz-123');
    expect(extractSpreadsheetId('1AbC_xYz-123')).toBe('1AbC_xYz-123');
  });

  it('round-trips full SchoolConfig cleanly through spreadsheet ranges', () => {
    const original = createDefaultSchoolConfig();
    original.absentees = [
      { id: 'abs-1', teacherId: 't-phy1', days: ['Monday', 'Tuesday'], reason: 'Workshop' },
    ];
    original.fixedSlots = [
      { id: 'fix-1', classId: '11-A', day: 'Friday', periodNumber: 8, label: 'Assembly' },
    ];
    const timetable = generateTimetable(original);

    const ranges = configToSheetRanges(original, timetable);
    const byTab: Record<string, string[][]> = {};
    for (const r of ranges) {
      const tab = r.range.split('!')[0];
      byTab[tab] = r.values.map((row) => row.map((cell) => String(cell)));
    }

    const parsed = sheetRangesToConfig(byTab);
    expect(parsed.isEmptySheet).toBe(false);
    expect(parsed.config.schoolName).toBe(original.schoolName);
    expect(parsed.config.teachers).toHaveLength(original.teachers.length);
    expect(parsed.config.classes).toHaveLength(original.classes.length);
    expect(parsed.config.absentees).toHaveLength(1);
    expect(parsed.config.absentees[0].days).toEqual(['Monday', 'Tuesday']);
    expect(parsed.config.fixedSlots).toHaveLength(1);
    expect(parsed.config.classes[0].assignments).toHaveLength(
      original.classes[0].assignments.length
    );

    const genTab = byTab.Generated_Timetable;
    expect(genTab.length).toBeGreaterThan(10);
  });

  it('marks empty spreadsheet so backend seeds defaults automatically', () => {
    const parsed = sheetRangesToConfig({
      Settings: [['Key', 'Value']],
      Teachers: [['id', 'name']],
      Classes: [['id', 'name']],
    });
    expect(parsed.isEmptySheet).toBe(true);
  });
});
