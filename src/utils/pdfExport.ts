import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { ClassTimetable, GeneratedTimetable, SchoolConfig } from '../../shared/types.js';

function appendClassPage(
  doc: jsPDF,
  ct: ClassTimetable,
  config: SchoolConfig,
  generatedAt: string,
  isFirstPage: boolean
): void {
  if (!isFirstPage) {
    doc.addPage('a4', 'landscape');
  }

  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 12;

  // Header block (pure black & white)
  doc.setTextColor(0, 0, 0);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(config.schoolName, margin, 14);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(
    `${config.academicYear}  |  Class ${ct.className} (${ct.stream})  |  ${ct.room}  |  Class Teacher: ${ct.classTeacherName}`,
    margin,
    20
  );

  doc.setFontSize(8);
  const dateLabel = `Generated: ${new Date(generatedAt).toLocaleString()}`;
  doc.text(dateLabel, pageWidth - margin, 14, { align: 'right' });

  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.4);
  doc.line(margin, 23, pageWidth - margin, 23);

  const head = [
    [
      'Period / Time',
      ...config.activeDays.map((d) => d.toUpperCase()),
    ],
  ];

  const body = config.schedule.map((slot) => {
    if (slot.isBreak) {
      return [
        `${slot.label}\n${slot.startTime}–${slot.endTime}`,
        ...config.activeDays.map(() => '— BREAK —'),
      ];
    }
    const pNum = slot.periodNumber!;
    return [
      `${slot.label}\n${slot.startTime}–${slot.endTime}`,
      ...config.activeDays.map((day) => {
        const cell = ct.grid[day]?.[pNum];
        if (!cell) return 'Free / Study';
        if (cell.isAbsentUncovered) {
          return `${cell.subjectName}\n[UNCOVERED: ${cell.originalTeacherName}]`;
        }
        if (cell.isSubstitution) {
          return `${cell.subjectName}\n${cell.teacherName}\n(For: ${cell.originalTeacherName})`;
        }
        return `${cell.subjectName}\n${cell.teacherName}`;
      }),
    ];
  });

  autoTable(doc, {
    startY: 26,
    head,
    body,
    theme: 'grid',
    margin: { left: margin, right: margin },
    styles: {
      font: 'helvetica',
      fontSize: 7.5,
      textColor: [0, 0, 0],
      lineColor: [0, 0, 0],
      lineWidth: 0.25,
      cellPadding: 2.2,
      valign: 'middle',
      halign: 'center',
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: [17, 17, 17],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8,
    },
    columnStyles: {
      0: {
        cellWidth: 30,
        fontStyle: 'bold',
        fillColor: [246, 246, 246],
        halign: 'left',
      },
    },
    didParseCell: (data) => {
      if (data.section === 'body') {
        const slot = config.schedule[data.row.index];
        if (slot?.isBreak) {
          data.cell.styles.fillColor = [240, 240, 240];
          data.cell.styles.fontStyle = 'italic';
          data.cell.styles.fontSize = 7;
        }
      }
    },
  });

  const finalY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 165;

  // Footer legend / coordinator sign-off
  const classObj = config.classes.find((c) => c.id === ct.classId);
  if (classObj && finalY < 188) {
    const summaryText = classObj.assignments
      .map((a) => `${a.subjectCode}: ${a.subjectName} (${a.periodsPerWeek}/wk)`)
      .join('   •   ');
    doc.setFontSize(7.2);
    doc.setFont('helvetica', 'normal');
    const wrapped = doc.splitTextToSize(`Weekly Allocation: ${summaryText}`, pageWidth - margin * 2);
    doc.text(wrapped, margin, finalY + 6);
  }

  doc.setFontSize(8);
  doc.text('Coordinator Signature: ________________________', pageWidth - margin, 200, {
    align: 'right',
  });
}

export function exportAllClassesPdf(
  timetable: GeneratedTimetable,
  config: SchoolConfig,
  onlyClassId?: string
): void {
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const targets = onlyClassId
    ? timetable.classTimetables.filter((c) => c.classId === onlyClassId)
    : timetable.classTimetables;

  targets.forEach((ct, index) => {
    appendClassPage(doc, ct, config, timetable.generatedAt, index === 0);
  });

  // If exporting all classes and there are substitutions/absences, add a summary page at the end
  if (!onlyClassId && timetable.substitutions.length > 0) {
    doc.addPage('a4', 'landscape');
    const margin = 12;
    doc.setTextColor(0, 0, 0);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.text(`${config.schoolName} — Absentee & Substitution Log`, margin, 15);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text(
      `Total Substitutions: ${timetable.stats.substitutionsCount}  |  Uncovered Slots: ${timetable.stats.uncoveredCount}`,
      margin,
      21
    );

    autoTable(doc, {
      startY: 26,
      head: [['Class', 'Day', 'Period', 'Subject', 'Absent Teacher', 'Assigned Substitute', 'Status']],
      body: timetable.substitutions.map((s) => [
        s.className,
        s.day,
        `Period ${s.periodNumber}`,
        s.subjectName,
        s.absentTeacherName,
        s.substituteTeacherName ?? '— None Available —',
        s.status.toUpperCase(),
      ]),
      theme: 'grid',
      margin: { left: margin, right: margin },
      styles: {
        font: 'helvetica',
        fontSize: 8.5,
        textColor: [0, 0, 0],
        lineColor: [0, 0, 0],
        lineWidth: 0.25,
      },
      headStyles: {
        fillColor: [17, 17, 17],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
      },
    });
  }

  const fileName = onlyClassId
    ? `timetable-${onlyClassId.toLowerCase()}.pdf`
    : `school-timetable-all-classes.pdf`;
  doc.save(fileName);
}
