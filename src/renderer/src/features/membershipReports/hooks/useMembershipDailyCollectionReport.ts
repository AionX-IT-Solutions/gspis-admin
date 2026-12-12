import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useToast } from '@/app/hooks/useToast'
import { useAppStore } from '@/app/store/app.store'
import { usePermissions } from '@/app/hooks/usePermissions'
import { useDocumentPreview } from '@/shared/hooks/useDocumentPreview'
import { uploadFile } from '@/shared/lib/storageSync'
import { formatDate, todayLocalIso } from '@/shared/lib/utils'
import { useTroopsStore } from '@/features/troops/store/troops.store'
import { useTroopRegistrationStore } from '@/features/troopRegistration/store/troopRegistration.store'
import { useDistrictCommitteeStore } from '@/features/districtCommittee/store/districtCommittee.store'
import { useDistrictCommitteeRegistrationStore } from '@/features/districtCommittee/store/districtCommitteeRegistration.store'
import { useBarangayCommitteeStore } from '@/features/barangayCommittee/store/barangayCommittee.store'
import { useBarangayCommitteeRegistrationStore } from '@/features/barangayCommittee/store/barangayCommitteeRegistration.store'
import { useTrefoilGuildStore } from '@/features/trefoilGuild/store/trefoilGuild.store'
import { useTrefoilGuildRegistrationStore } from '@/features/trefoilGuild/store/trefoilGuildRegistration.store'
import { useIccgMemberStore } from '@/features/iccgRegistration/store/iccgMember.store'
import { useIccgRegistrationStore } from '@/features/iccgRegistration/store/iccgRegistration.store'
import { useOavfStore } from '@/features/oavf/store/oavf.store'
import { useOavfMemberStore } from '@/features/oavf/store/oavfMember.store'
import { useHonoraryMemberRegistrationStore } from '@/features/honoraryMember/store/honoraryMemberRegistration.store'
import { useHonoraryMemberStore } from '@/features/honoraryMember/store/honoraryMember.store'
import { useAssociateMemberRegistrationStore } from '@/features/associateMember/store/associateMemberRegistration.store'
import { useAssociateMemberStore } from '@/features/associateMember/store/associateMember.store'
import { useCouncilBoardRegistrationStore } from '@/features/councilBoardRegistration/store/councilBoardRegistration.store'
import { buildMembershipCollectionRows } from '../lib/membershipCollectionRows'
import { useMembershipDailyCollectionsStore } from '../store/membershipDailyCollections.store'
import {
  PERSON_TAG_COLUMNS,
  MEMBERSHIP_REPORT_PAGE_SIZE,
  type ManualMembershipReceiptLine,
  type MembershipReportAttachment,
  type PersonTag,
  type RowOverride
} from '../types/membershipDailyCollection.types'
import {
  exportMembershipDailyCollectionExcel,
  exportMembershipDailyCollectionPdf,
  exportMembershipDailyCollectionDocx,
  buildMembershipDailyCollectionPdfDoc,
  type MembershipCollectionExportRow,
  type MembershipDailyCollectionData
} from '../lib/membershipDailyCollectionExport'

export interface MembershipReportDisplayRow {
  id: string
  isManual: boolean
  payor: string
  troopNo: string
  district: string
  regFormNo: string
  rorDate: string
  rorNo: string
  amount: number
  counts: Partial<Record<PersonTag, number>>
  depositedAmount: number
  dateDeposited: string
  remarks: string
}

/** One physical "sheet" worth of rows (at most MEMBERSHIP_REPORT_PAGE_SIZE) plus that sheet's
 *  own totals — N°/Series/Date and the Prepared/Approved/Noted By names stay the SAME single
 *  values across every page of a day (there's still only one underlying report record), but
 *  each page's row numbering and cash totals are its own, computed from just its own slice. */
export interface MembershipReportPage {
  rows: MembershipReportDisplayRow[]
  columnTotals: Partial<Record<PersonTag, number>>
  totalCashCollection: number
  totalDeposited: number
  underOverDeposit: number
}

function paginateRows(rows: MembershipReportDisplayRow[]): MembershipReportPage[] {
  const chunks: MembershipReportDisplayRow[][] = []
  for (let i = 0; i < rows.length; i += MEMBERSHIP_REPORT_PAGE_SIZE) {
    chunks.push(rows.slice(i, i + MEMBERSHIP_REPORT_PAGE_SIZE))
  }
  if (chunks.length === 0) chunks.push([])
  return chunks.map((pageRows) => {
    const columnTotals: Partial<Record<PersonTag, number>> = {}
    for (const row of pageRows) {
      for (const col of PERSON_TAG_COLUMNS) {
        if (row.counts[col.key]) {
          columnTotals[col.key] = (columnTotals[col.key] ?? 0) + (row.counts[col.key] ?? 0)
        }
      }
    }
    const totalCashCollection = pageRows.reduce((s, r) => s + r.amount, 0)
    const totalDeposited = pageRows.reduce((s, r) => s + r.depositedAmount, 0)
    return {
      rows: pageRows,
      columnTotals,
      totalCashCollection,
      totalDeposited,
      underOverDeposit: totalCashCollection - totalDeposited
    }
  })
}

function newManualLine(): ManualMembershipReceiptLine {
  return {
    id: crypto.randomUUID(),
    payor: '',
    troopNo: '',
    district: '',
    regFormNo: '',
    rorNo: '',
    rorDate: '',
    amount: 0,
    personCount: 0,
    depositedAmount: 0,
    dateDeposited: '',
    remarks: ''
  }
}

export function useMembershipDailyCollectionReport() {
  const { t } = useTranslation()
  const toast = useToast()
  const preview = useDocumentPreview()
  const { hasPermission } = usePermissions()
  const canManage = hasPermission('manage:membershipReports')
  const currentUser = useAppStore((s) => s.currentUser)

  const reports = useMembershipDailyCollectionsStore((s) => s.reports)
  const saveReportAction = useMembershipDailyCollectionsStore((s) => s.saveReport)
  const addAttachmentAction = useMembershipDailyCollectionsStore((s) => s.addAttachment)
  const deleteAttachmentAction = useMembershipDailyCollectionsStore((s) => s.deleteAttachment)
  const hydrateReports = useMembershipDailyCollectionsStore((s) => s.hydrate)

  const troops = useTroopsStore((s) => s.troops)
  const scoutMembers = useTroopsStore((s) => s.scoutMembers)
  const hydrateTroops = useTroopsStore((s) => s.hydrate)
  const troopRegistrations = useTroopRegistrationStore((s) => s.registrations)
  const hydrateTroopRegistrations = useTroopRegistrationStore((s) => s.hydrate)
  const districtCommittees = useDistrictCommitteeStore((s) => s.committees)
  const districtCommitteeMembers = useDistrictCommitteeStore((s) => s.members)
  const hydrateDistrictCommittee = useDistrictCommitteeStore((s) => s.hydrate)
  const districtCommitteeRegistrations = useDistrictCommitteeRegistrationStore(
    (s) => s.registrations
  )
  const hydrateDistrictCommitteeRegistration = useDistrictCommitteeRegistrationStore(
    (s) => s.hydrate
  )
  const barangayCommittees = useBarangayCommitteeStore((s) => s.committees)
  const barangayCommitteeMembers = useBarangayCommitteeStore((s) => s.members)
  const hydrateBarangayCommittee = useBarangayCommitteeStore((s) => s.hydrate)
  const barangayCommitteeRegistrations = useBarangayCommitteeRegistrationStore(
    (s) => s.registrations
  )
  const hydrateBarangayCommitteeRegistration = useBarangayCommitteeRegistrationStore(
    (s) => s.hydrate
  )
  const trefoilGuilds = useTrefoilGuildStore((s) => s.guilds)
  const trefoilGuildMembers = useTrefoilGuildStore((s) => s.members)
  const hydrateTrefoilGuild = useTrefoilGuildStore((s) => s.hydrate)
  const trefoilGuildRegistrations = useTrefoilGuildRegistrationStore((s) => s.registrations)
  const hydrateTrefoilGuildRegistration = useTrefoilGuildRegistrationStore((s) => s.hydrate)
  const iccgMembers = useIccgMemberStore((s) => s.members)
  const hydrateIccgMember = useIccgMemberStore((s) => s.hydrate)
  const iccgRegistrations = useIccgRegistrationStore((s) => s.registrations)
  const hydrateIccgRegistration = useIccgRegistrationStore((s) => s.hydrate)
  const oavfRegistrations = useOavfStore((s) => s.registrations)
  const hydrateOavf = useOavfStore((s) => s.hydrate)
  const oavfMembers = useOavfMemberStore((s) => s.members)
  const hydrateOavfMember = useOavfMemberStore((s) => s.hydrate)
  const honoraryMemberRegistrations = useHonoraryMemberRegistrationStore((s) => s.registrations)
  const hydrateHonoraryMemberRegistration = useHonoraryMemberRegistrationStore((s) => s.hydrate)
  const honoraryMembers = useHonoraryMemberStore((s) => s.members)
  const hydrateHonoraryMember = useHonoraryMemberStore((s) => s.hydrate)
  const associateMemberRegistrations = useAssociateMemberRegistrationStore((s) => s.registrations)
  const hydrateAssociateMemberRegistration = useAssociateMemberRegistrationStore((s) => s.hydrate)
  const associateMembers = useAssociateMemberStore((s) => s.members)
  const hydrateAssociateMember = useAssociateMemberStore((s) => s.hydrate)
  const councilBoardRegistrations = useCouncilBoardRegistrationStore((s) => s.registrations)
  const hydrateCouncilBoardRegistration = useCouncilBoardRegistrationStore((s) => s.hydrate)

  async function handleRefresh() {
    await Promise.all([
      hydrateReports(true),
      hydrateTroops(true),
      hydrateTroopRegistrations(true),
      hydrateDistrictCommittee(true),
      hydrateDistrictCommitteeRegistration(true),
      hydrateBarangayCommittee(true),
      hydrateBarangayCommitteeRegistration(true),
      hydrateTrefoilGuild(true),
      hydrateTrefoilGuildRegistration(true),
      hydrateIccgMember(true),
      hydrateIccgRegistration(true),
      hydrateOavf(true),
      hydrateOavfMember(true),
      hydrateHonoraryMemberRegistration(true),
      hydrateHonoraryMember(true),
      hydrateAssociateMemberRegistration(true),
      hydrateAssociateMember(true),
      hydrateCouncilBoardRegistration(true)
    ])
  }

  // Single calendar date by default, matching the paper form's one-report-per-day convention
  // — widening dateTo past dateFrom switches to a read-only consolidated view across every
  // saved day in between, same as Accounting's own Daily Collections tab.
  const [dateFrom, setDateFromRaw] = useState(todayLocalIso())
  const [dateTo, setDateToRaw] = useState(todayLocalIso())
  const isRange = dateFrom !== dateTo

  function setDateFrom(value: string) {
    setDateFromRaw(value)
    setDateToRaw((prev) => (value > prev ? value : prev))
  }
  function setDateTo(value: string) {
    setDateToRaw(value)
    setDateFromRaw((prev) => (value < prev ? value : prev))
  }

  const existingReport = !isRange ? (reports.find((r) => r.date === dateFrom) ?? null) : null

  const [manualRows, setManualRows] = useState<ManualMembershipReceiptLine[]>([])
  const [rowOverrides, setRowOverrides] = useState<Record<string, RowOverride>>({})
  const [bankBranchCode, setBankBranchCode] = useState('')
  const [remarks, setRemarks] = useState('')
  const [preparedByName, setPreparedByName] = useState('')
  const [approvedByName, setApprovedByName] = useState('')
  const [notedByName, setNotedByName] = useState('')
  const [controlNo, setControlNo] = useState('')
  const [series, setSeries] = useState('')
  const [uploadingAttachment, setUploadingAttachment] = useState(false)

  useEffect(() => {
    if (isRange) return
    if (existingReport) {
      setManualRows(existingReport.manualRows)
      setRowOverrides(existingReport.rowOverrides)
      setBankBranchCode(existingReport.bankBranchCode ?? '')
      setRemarks(existingReport.remarks ?? '')
      setPreparedByName(existingReport.preparedBy ?? '')
      setApprovedByName(existingReport.approvedByName ?? '')
      setNotedByName(existingReport.notedByName ?? '')
      setControlNo(existingReport.controlNo ?? '')
      setSeries(existingReport.series ?? '')
      return
    }
    setManualRows([])
    setRowOverrides({})
    setBankBranchCode('')
    setRemarks('')
    setPreparedByName('')
    setApprovedByName('')
    setNotedByName('')
    setControlNo('')
    setSeries('')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dateFrom, isRange, existingReport?.id])

  // Clears the single-day editable state on entering range mode, so a stale in-progress edit
  // doesn't render mixed in with the range's read-only rows.
  useEffect(() => {
    if (!isRange) return
    setManualRows([])
    setRowOverrides({})
  }, [isRange])

  const rawAutoRows = useMemo(
    () =>
      buildMembershipCollectionRows({
        troops,
        scoutMembers,
        troopRegistrations,
        districtCommittees,
        districtCommitteeMembers,
        districtCommitteeRegistrations,
        barangayCommittees,
        barangayCommitteeMembers,
        barangayCommitteeRegistrations,
        trefoilGuilds,
        trefoilGuildMembers,
        trefoilGuildRegistrations,
        iccgMembers,
        iccgRegistrations,
        oavfRegistrations,
        oavfMembers,
        honoraryMemberRegistrations,
        honoraryMembers,
        associateMemberRegistrations,
        associateMembers,
        councilBoardRegistrations
      }),
    [
      troops,
      scoutMembers,
      troopRegistrations,
      districtCommittees,
      districtCommitteeMembers,
      districtCommitteeRegistrations,
      barangayCommittees,
      barangayCommitteeMembers,
      barangayCommitteeRegistrations,
      trefoilGuilds,
      trefoilGuildMembers,
      trefoilGuildRegistrations,
      iccgMembers,
      iccgRegistrations,
      oavfRegistrations,
      oavfMembers,
      honoraryMemberRegistrations,
      honoraryMembers,
      associateMemberRegistrations,
      associateMembers,
      councilBoardRegistrations
    ]
  )

  const autoRows = useMemo(
    () => rawAutoRows.filter((r) => r.date >= dateFrom && r.date <= dateTo),
    [rawAutoRows, dateFrom, dateTo]
  )

  // Every saved report touching the selected range — only meaningful in range mode, where it
  // supplies the (read-only) manual rows, row overrides, and attachments that would otherwise
  // live behind each individual day's editable form.
  const rangeReports = useMemo(
    () => reports.filter((r) => r.date >= dateFrom && r.date <= dateTo),
    [reports, dateFrom, dateTo]
  )

  const effectiveManualRows = isRange ? rangeReports.flatMap((r) => r.manualRows) : manualRows
  const effectiveRowOverrides: Record<string, RowOverride> = isRange
    ? rangeReports.reduce(
        (acc, r) => ({ ...acc, ...r.rowOverrides }),
        {} as Record<string, RowOverride>
      )
    : rowOverrides
  const effectiveBankBranchCode = isRange
    ? (rangeReports.find((r) => r.bankBranchCode)?.bankBranchCode ?? '')
    : bankBranchCode
  const effectiveRemarks = isRange
    ? rangeReports
        .map((r) => r.remarks)
        .filter((r): r is string => !!r)
        .join('; ')
    : remarks
  const effectivePreparedByName = isRange
    ? (rangeReports.find((r) => r.preparedBy)?.preparedBy ?? '')
    : preparedByName
  const effectiveApprovedByName = isRange
    ? (rangeReports.find((r) => r.approvedByName)?.approvedByName ?? '')
    : approvedByName
  const effectiveNotedByName = isRange
    ? (rangeReports.find((r) => r.notedByName)?.notedByName ?? '')
    : notedByName
  const effectiveControlNo = isRange
    ? (rangeReports.find((r) => r.controlNo)?.controlNo ?? '')
    : controlNo
  const effectiveSeries = isRange ? (rangeReports.find((r) => r.series)?.series ?? '') : series
  const effectiveAttachments: MembershipReportAttachment[] = isRange
    ? rangeReports.flatMap((r) => r.attachments)
    : (existingReport?.attachments ?? [])

  const rows: MembershipReportDisplayRow[] = useMemo(() => {
    const fromAuto = autoRows.map((r) => {
      const ov = effectiveRowOverrides[r.id]
      return {
        id: r.id,
        isManual: false,
        payor: ov?.payor ?? r.payor,
        troopNo: r.troopNo ?? '',
        district: ov?.district ?? r.district ?? '',
        regFormNo: r.regFormNo ?? '',
        rorDate: r.rorDate ?? '',
        rorNo: r.rorNo ?? '',
        amount: r.amount,
        counts: r.personCounts ?? {},
        // Read-only on an auto row (always the troop's filed Total Remittance), so a
        // depositedAmount override saved back when this column was still typed in is ignored.
        depositedAmount: r.depositedAmount ?? 0,
        dateDeposited: ov?.dateDeposited ?? r.dateDeposited ?? '',
        remarks: ov?.remarks ?? ''
      }
    })
    const fromManual = effectiveManualRows.map((l) => ({
      id: l.id,
      isManual: true,
      payor: l.payor,
      troopNo: l.troopNo,
      district: l.district,
      regFormNo: l.regFormNo,
      rorDate: l.rorDate,
      rorNo: l.rorNo,
      amount: l.amount,
      counts: l.personTag ? { [l.personTag]: l.personCount } : {},
      depositedAmount: l.depositedAmount,
      dateDeposited: l.dateDeposited,
      remarks: l.remarks
    }))
    return [...fromAuto, ...fromManual]
  }, [autoRows, effectiveRowOverrides, effectiveManualRows])

  const pages: MembershipReportPage[] = useMemo(() => paginateRows(rows), [rows])

  function addManualRow() {
    if (!canManage || isRange) return
    setManualRows((p) => [...p, newManualLine()])
  }
  function updateManualRow(id: string, patch: Partial<ManualMembershipReceiptLine>) {
    if (isRange) return
    setManualRows((p) => p.map((l) => (l.id === id ? { ...l, ...patch } : l)))
  }
  function removeManualRow(id: string) {
    if (isRange) return
    setManualRows((p) => p.filter((l) => l.id !== id))
  }

  function setAutoRowOverride(rowId: string, patch: Partial<RowOverride>) {
    if (!canManage || isRange) return
    setRowOverrides((p) => ({ ...p, [rowId]: { ...p[rowId], ...patch } }))
  }

  function handleSave() {
    if (!canManage || isRange) return
    saveReportAction({
      date: dateFrom,
      manualRows,
      rowOverrides,
      bankBranchCode,
      remarks,
      approvedByName,
      notedByName,
      controlNo,
      series,
      preparedBy: preparedByName
    })
    toast.success(t('membershipReports.toast.saved'))
  }

  async function handleUploadAttachment(file: File) {
    if (!canManage || isRange) return
    setUploadingAttachment(true)
    try {
      const path = `membershipDailyCollectionAttachments/${dateFrom}/${Date.now()}-${file.name}`
      const url = await uploadFile(path, file)
      addAttachmentAction(dateFrom, {
        id: crypto.randomUUID(),
        name: file.name,
        url,
        storagePath: path,
        uploadedAt: new Date().toISOString(),
        uploadedBy: currentUser?.fullName ?? 'System'
      })
      toast.success(t('membershipReports.toast.attachmentUploaded'))
    } catch {
      toast.error(t('membershipReports.toast.attachmentFailed'))
    } finally {
      setUploadingAttachment(false)
    }
  }

  function handleDeleteAttachment(attachmentId: string) {
    if (!canManage || isRange || !existingReport) return
    deleteAttachmentAction(existingReport.id, attachmentId)
    toast.success(t('membershipReports.toast.attachmentDeleted'))
  }

  const dateLabel = isRange
    ? `${formatDate(dateFrom)} – ${formatDate(dateTo)}`
    : formatDate(dateFrom)

  const isSaved =
    !isRange &&
    !!existingReport &&
    JSON.stringify(existingReport.manualRows) === JSON.stringify(manualRows) &&
    JSON.stringify(existingReport.rowOverrides) === JSON.stringify(rowOverrides) &&
    (existingReport.bankBranchCode ?? '') === bankBranchCode &&
    (existingReport.remarks ?? '') === remarks &&
    (existingReport.preparedBy ?? '') === preparedByName &&
    (existingReport.approvedByName ?? '') === approvedByName &&
    (existingReport.notedByName ?? '') === notedByName &&
    (existingReport.controlNo ?? '') === controlNo &&
    (existingReport.series ?? '') === series

  function toExportRow(r: MembershipReportDisplayRow): MembershipCollectionExportRow {
    return {
      payor: r.payor,
      troopNo: r.troopNo,
      district: r.district,
      regFormNo: r.regFormNo,
      rorDate: r.rorDate ? formatDate(r.rorDate) : '',
      rorNo: r.rorNo,
      amount: r.amount,
      counts: r.counts,
      totalDeposited: r.depositedAmount,
      dateDeposited: r.dateDeposited ? formatDate(r.dateDeposited) : '',
      remarks: r.remarks
    }
  }

  function reportData(): MembershipDailyCollectionData {
    return {
      dateLabel,
      controlNo: effectiveControlNo,
      series: effectiveSeries,
      preparedBy: effectivePreparedByName,
      approvedByName: effectiveApprovedByName,
      notedByName: effectiveNotedByName,
      pages: pages.map((page) => page.rows.map(toExportRow)),
      bankBranchCode: effectiveBankBranchCode,
      remarks: effectiveRemarks
    }
  }

  async function handleView() {
    preview.openPreview(await buildMembershipDailyCollectionPdfDoc(reportData()))
  }
  function handleExportExcel() {
    exportMembershipDailyCollectionExcel(reportData())
    toast.success(t('membershipReports.toast.excel'))
  }
  function handleExportPdf() {
    exportMembershipDailyCollectionPdf(reportData())
    toast.success(t('membershipReports.toast.pdf'))
  }
  function handleExportWord() {
    exportMembershipDailyCollectionDocx(reportData())
    toast.success(t('membershipReports.toast.word'))
  }

  return {
    canManage,
    dateFrom,
    setDateFrom,
    dateTo,
    setDateTo,
    isRange,
    dateLabel,
    pages,
    bankBranchCode: effectiveBankBranchCode,
    setBankBranchCode,
    remarks: effectiveRemarks,
    setRemarks,
    preparedByName: effectivePreparedByName,
    setPreparedByName,
    approvedByName: effectiveApprovedByName,
    setApprovedByName,
    notedByName: effectiveNotedByName,
    setNotedByName,
    controlNo: effectiveControlNo,
    setControlNo,
    series: effectiveSeries,
    setSeries,
    addManualRow,
    updateManualRow,
    removeManualRow,
    setAutoRowOverride,
    isSaved,
    handleSave,
    handleRefresh,
    attachments: effectiveAttachments,
    uploadingAttachment,
    handleUploadAttachment,
    handleDeleteAttachment,
    preview,
    handleView,
    handleExportExcel,
    handleExportPdf,
    handleExportWord
  }
}
