import { describe, expect, it } from 'vitest'
import {
  buildExceptionSummary,
  buildPeriodExceptionSummaries,
  filterAssignmentRowsForStudent,
  filterAssignmentsForContactDate,
  filterVisibleStudentAssignments,
  getHelperSubjectIds,
  getHelperSubjectPermissions,
  getEligibleHelperTermIds,
  groupStudentAssignments,
  mapStudentAssignmentRow,
  pickDefaultTermId,
} from './studentService.js'
import {
  academicTermReferenceDate,
  isAcademicTermEnded,
  pickDefaultAcademicTermId,
} from '../lib/academicTerm.js'

describe('學期日期判斷', () => {
  const terms = [
    { id: 'term-1', starts_on: '2026-08-10', ends_on: '2026-11-15' },
    { id: 'term-2', starts_on: '2026-11-30', ends_on: '2027-03-14' },
  ]

  it('進入第二學期後自動選擇第二學期', () => {
    expect(pickDefaultAcademicTermId(terms, '2026-11-30')).toBe('term-2')
  })

  it('學期間隔預選下一個學期，學年結束後保留最後一學期', () => {
    expect(pickDefaultAcademicTermId(terms, '2026-11-20')).toBe('term-2')
    expect(pickDefaultAcademicTermId(terms, '2027-07-01')).toBe('term-2')
  })

  it('查詢分組歷史時將日期限制在該學期範圍內', () => {
    expect(academicTermReferenceDate(terms[0], '2026-07-01')).toBe('2026-08-10')
    expect(academicTermReferenceDate(terms[0], '2026-10-01')).toBe('2026-10-01')
    expect(academicTermReferenceDate(terms[0], '2026-11-30')).toBe('2026-11-15')
  })

  it('可判斷已結束學期', () => {
    expect(isAcademicTermEnded(terms[0], '2026-11-30')).toBe(true)
    expect(isAcademicTermEnded(terms[1], '2026-11-30')).toBe(false)
  })
})

describe('學生聯絡簿資料', () => {
  const terms = [
    { id: 'term-1', starts_on: '2026-08-10', ends_on: '2026-11-15' },
    { id: 'term-2', starts_on: '2026-11-30', ends_on: '2027-03-14' },
  ]

  it('開學前預設最近一個學期', () => {
    expect(pickDefaultTermId(terms, '2026-07-19')).toBe('term-1')
  })

  it('第二學期開始當天自動切換第二學期', () => {
    expect(pickDefaultTermId(terms, '2026-11-30')).toBe('term-2')
  })

  it('保留作業的科目與分組快照', () => {
    expect(mapStudentAssignmentRow({
      id: 'assignment-id', academic_term_id: 'term-1', assignment_date: '2026-08-10',
      content: '完成習作', due_at: '2026-08-11T00:00:00Z',
      target_type: 'group', target_group_code: 'B', published_by_display_name: '測試導師',
      class_subjects: { subjects: { code: 'math', name: '數學' } },
    })).toMatchObject({
      id: 'assignment-id', targetType: 'group', targetGroupCode: 'B',
      subject: { code: 'math', name: '數學' },
    })
  })

  it('兼任幹部的學生首頁只保留自己是作業對象的分組作業', () => {
    const assignmentRows = [
      { id: 'english-a', target_type: 'group', target_group_code: 'A', assignment_date: '2026-09-19' },
      { id: 'english-b', target_type: 'group', target_group_code: 'B', assignment_date: '2026-09-19' },
      { id: 'common', target_type: 'common', target_group_code: null, assignment_date: '2026-09-19' },
    ]
    const recipientRows = [
      { assignment_id: 'english-b', submitted_at: null },
      { assignment_id: 'common', submitted_at: null },
    ]

    expect(filterAssignmentRowsForStudent(assignmentRows, recipientRows, '2026-09-19').map((item) => item.id))
      .toEqual(['english-b', 'common'])
  })

  it('預先建立的作業在指定日期前不進入學生資料，指定當天才顯示', () => {
    const assignmentRows = [{ id: 'future', assignment_date: '2026-09-21', content: '指定練習' }]
    const recipientRows = [{ assignment_id: 'future', submitted_at: null }]
    expect(filterAssignmentRowsForStudent(assignmentRows, recipientRows, '2026-09-18')).toEqual([])
    expect(filterAssignmentRowsForStudent(assignmentRows, recipientRows, '2026-09-19')).toEqual([])
    expect(filterAssignmentRowsForStudent(assignmentRows, recipientRows, '2026-09-20')).toEqual([])
    expect(filterAssignmentRowsForStudent(assignmentRows, recipientRows, '2026-09-21')).toEqual(assignmentRows)
  })

  it('不同科目的共同或同組作業會合併成同一區塊', () => {
    const groups = groupStudentAssignments([
      { id: 'english-b', targetType: 'group', targetGroupCode: 'B', subject: { name: '英語' } },
      { id: 'math-common', targetType: 'common', targetGroupCode: null, subject: { name: '數學' } },
      { id: 'individual', targetType: 'individual', targetGroupCode: null, subject: { name: '自然' } },
      { id: 'math-b', targetType: 'group', targetGroupCode: 'B', subject: { name: '數學' } },
      { id: 'science-common', targetType: 'common', targetGroupCode: null, subject: { name: '自然' } },
    ])
    expect(groups.map((group) => group.label)).toEqual(['共同', '個別指定', 'B 組'])
    expect(groups[0].assignments.map((item) => item.id)).toEqual(['math-common', 'science-common'])
    expect(groups[1].assignments.map((item) => item.id)).toEqual(['individual'])
    expect(groups[2].assignments.map((item) => item.id)).toEqual(['english-b', 'math-b'])
  })

  it('學生端只顯示尚未繳交且屬於目前學期的作業', () => {
    const assignments = [
      { id: 'open-current', academicTermId: 'term-1', submittedAt: null },
      { id: 'submitted-current', academicTermId: 'term-1', submittedAt: '2026-08-11T08:00:00Z' },
      { id: 'exempt-current', academicTermId: 'term-1', submittedAt: null, isExempt: true },
      { id: 'open-other-term', academicTermId: 'term-2', submittedAt: null },
    ]
    expect(filterVisibleStudentAssignments(assignments, 'term-1').map((item) => item.id))
      .toEqual(['open-current'])
  })

  it('今天與歷史日期都顯示截至該日仍未完成的作業', () => {
    const assignments = [
      {
        id: 'today-open',
        academicTermId: 'term-1',
        assignmentDate: '2026-08-12',
        submittedAt: null,
      },
      {
        id: 'past-submitted',
        academicTermId: 'term-1',
        assignmentDate: '2026-08-11',
        submittedAt: '2026-08-12T08:00:00Z',
      },
      {
        id: 'past-open',
        academicTermId: 'term-1',
        assignmentDate: '2026-08-11',
        submittedAt: null,
      },
      {
        id: 'future-open',
        academicTermId: 'term-1',
        assignmentDate: '2026-08-13',
        submittedAt: null,
      },
    ]
    expect(filterAssignmentsForContactDate(
      assignments,
      'term-1',
      '2026-08-12',
    ).map((item) => item.id)).toEqual(['today-open', 'past-open'])
    expect(filterAssignmentsForContactDate(
      assignments,
      'term-1',
      '2026-08-11',
    ).map((item) => item.id)).toEqual(['past-open'])
  })

  it('相鄰兩日沒有新作業時顯示相同待辦清單', () => {
    const assignments = [
      {
        id: 'older-open',
        academicTermId: 'term-1',
        assignmentDate: '2026-10-28',
        submittedAt: null,
      },
      {
        id: 'october-30-open',
        academicTermId: 'term-1',
        assignmentDate: '2026-10-30',
        submittedAt: null,
      },
      {
        id: 'october-30-submitted',
        academicTermId: 'term-1',
        assignmentDate: '2026-10-30',
        submittedAt: '2026-10-31T08:00:00Z',
      },
    ]

    const october30 = filterAssignmentsForContactDate(
      assignments,
      'term-1',
      '2026-10-30',
    ).map((item) => item.id)
    const october31 = filterAssignmentsForContactDate(
      assignments,
      'term-1',
      '2026-10-31',
    ).map((item) => item.id)

    expect(october30).toEqual(['older-open', 'october-30-open'])
    expect(october31).toEqual(october30)
  })

  it('補交提醒在保留期限內顯示，期限後消失，累積遲交不消失', () => {
    const future = new Date(Date.now() + 60_000).toISOString()
    const past = new Date(Date.now() - 60_000).toISOString()
    const summary = buildExceptionSummary([
      { initialReason: 'late', workflowState: 'made_up', hideAfter: future, countsAsLate: true },
      { initialReason: 'incomplete', workflowState: 'made_up', hideAfter: past, countsAsLate: false },
      { initialReason: 'not_brought', workflowState: 'open', hideAfter: null, countsAsLate: false },
    ])
    expect(summary.visible).toHaveLength(2)
    expect(summary.lateCount).toBe(1)
    expect(summary.notBroughtCount).toBe(1)
  })

  it('需補考列為待處理但不增加其他累積次數', () => {
    const summary = buildExceptionSummary([{
      initialReason: 'retest_required',
      currentReason: 'retest_required',
      workflowState: 'open',
      countsAsMissing: false,
      countsAsLate: false,
    }])

    expect(summary.openCount).toBe(1)
    expect(summary.incompleteCount).toBe(0)
    expect(summary.notBroughtCount).toBe(0)
    expect(summary.lateCount).toBe(0)
    expect(summary.visible).toHaveLength(1)
  })

  it('無法完成視為免除，不列入待處理次數', () => {
    const summary = buildExceptionSummary([{
      initialReason: 'exempt',
      currentReason: 'exempt',
      workflowState: 'open',
      countsAsMissing: false,
      countsAsLate: false,
    }])

    expect(summary.openCount).toBe(0)
    expect(summary.incompleteCount).toBe(0)
    expect(summary.lateCount).toBe(0)
    expect(summary.visible).toHaveLength(1)
  })

  it('已取消作業的既有遲交仍納入期間統計', () => {
    const summaries = buildPeriodExceptionSummaries({
      assignments: [{ id: 'cancelled-assignment', dueAt: '2026-08-12T08:00:00+08:00' }],
      exceptions: [{ assignmentId: 'cancelled-assignment', workflowState: 'made_up', countsAsLate: true }],
      terms: [{ id: 'term-id', semester: 1, starts_on: '2026-08-10', ends_on: '2026-11-15' }],
      selectedTermId: 'term-id',
      today: '2026-08-12',
    })

    expect(summaries.find((summary) => summary.key === 'week').lateCount).toBe(1)
    expect(summaries.find((summary) => summary.key === 'term').lateCount).toBe(1)
  })

  it('依作業繳交期限同時產生四種期間統計', () => {
    const assignments = [
      { id: 'week-item', dueAt: '2026-08-12T08:00:00+08:00' },
      { id: 'month-item', dueAt: '2026-08-25T08:00:00+08:00' },
      { id: 'term-item', dueAt: '2026-10-01T08:00:00+08:00' },
      { id: 'gap-item', dueAt: '2026-11-20T08:00:00+08:00' },
    ]
    const exceptions = [
      { assignmentId: 'week-item', currentReason: 'incomplete', workflowState: 'open', countsAsLate: false },
      { assignmentId: 'month-item', currentReason: 'not_brought', workflowState: 'made_up', countsAsLate: true },
      { assignmentId: 'term-item', currentReason: 'late', workflowState: 'made_up', countsAsLate: true },
      { assignmentId: 'gap-item', currentReason: 'incomplete', workflowState: 'open', countsAsLate: false },
    ]
    const summaries = buildPeriodExceptionSummaries({
      assignments,
      exceptions,
      terms: [
        { id: 'term-1', semester: 1, starts_on: '2026-08-10', ends_on: '2026-11-15' },
        { id: 'term-2', semester: 2, starts_on: '2026-11-30', ends_on: '2027-03-14' },
      ],
      selectedTermId: 'term-1',
      today: '2026-08-12',
    })
    expect(summaries.map((item) => item.key)).toEqual(['week', 'month', 'term', 'year'])
    expect(summaries[0]).toMatchObject({ openCount: 1, incompleteCount: 1, lateCount: 0 })
    expect(summaries[1]).toMatchObject({ incompleteCount: 1, notBroughtCount: 1, lateCount: 1 })
    expect(summaries[2]).toMatchObject({ incompleteCount: 1, notBroughtCount: 1, lateCount: 2 })
    expect(summaries[3]).toMatchObject({ incompleteCount: 2, notBroughtCount: 1, lateCount: 2 })
  })

  it('科目小老師只取得被指派科目，作業長取得全部科目', () => {
    const subjects = [{ id: 'math-id', code: 'math' }, { id: 'english-id', code: 'english' }, { id: 'science-id', code: 'science' }]
    expect(getHelperSubjectIds([
      { academicTermId: 'term-1', helperRole: 'subject_helper', classSubjectId: 'math-id' },
      { academicTermId: 'term-2', helperRole: 'subject_helper', classSubjectId: 'english-id' },
    ], subjects, 'term-1')).toEqual(['math-id'])
    expect(getHelperSubjectIds([
      { academicTermId: 'term-1', helperRole: 'homework_leader', classSubjectId: null },
    ], subjects, 'term-1')).toEqual(['math-id', 'english-id', 'science-id'])
    expect(getHelperSubjectPermissions([
      { academicTermId: 'term-1', helperRole: 'subject_helper', classSubjectId: 'math-id', targetGroupCode: 'B' },
      { academicTermId: 'term-1', helperRole: 'subject_helper', classSubjectId: 'science-id', targetGroupCode: null },
    ], subjects, 'term-1')).toEqual([
      expect.objectContaining({ id: 'math-id', allowedTargetGroups: ['B'] }),
      expect.objectContaining({ id: 'science-id', allowedTargetGroups: ['common'] }),
    ])
  })

  it('開學前可預先操作，學期結束後不再保留幹部操作權', () => {
    const helperAssignments = [
      { academicTermId: 'term-1', startsOn: '2026-08-10', endsOn: '2026-11-15' },
      { academicTermId: 'term-2', startsOn: '2026-11-30', endsOn: '2027-03-14' },
    ]
    expect(getEligibleHelperTermIds(helperAssignments, terms, '2026-07-19')).toEqual(['term-1'])
    expect(getEligibleHelperTermIds(helperAssignments, terms, '2026-11-20')).toEqual(['term-2'])
  })
})
