import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useToast } from '@/app/hooks/useToast'
import { usePermissions } from '@/app/hooks/usePermissions'
import { useOrgSettingsStore } from '@/app/store/orgSettings.store'
import { getMembershipYearLabel } from '@/features/troops/lib/membershipYear'
import { todayLocalIso } from '@/shared/lib/utils'
import { orgHeader } from '@/shared/data/signatories.data'
import { ILOCOS_SUR_DISTRICTS } from '@/shared/data/districts.data'
import { useTrefoilGuildStore } from '../store/trefoilGuild.store'
import { useTrefoilGuildRegistrationStore } from '../store/trefoilGuildRegistration.store'
import { TREFOIL_GUILD_POSITIONS } from '../types/trefoilGuild.types'
import {
  emptyRemittance,
  remittanceForHeadcount,
  type RegistrationMember,
  type RegistrationRemittance,
  type TrefoilGuildRegistration
} from '../types/trefoilGuildRegistration.types'

export interface MemberFormRow extends RegistrationMember {
  rowId: string
}

// The real paper form pre-prints these 3 rows (Chairman, Secretary, Treasurer) before its
// "Members" rows — same "fixed, always-present slots" treatment as Barangay Committee's own
// FIXED_COMMITTEE_POSITIONS (see useBarangayCommitteeRegistrationForm.ts).
const FIXED_GUILD_POSITIONS = TREFOIL_GUILD_POSITIONS.filter((p) => p !== 'Member')
// ...then exactly 9 "Member" rows below them — a fixed 12-row page, not an open-ended roster,
// so there's no Add/Remove Member affordance here at all.
const MEMBER_ROW_COUNT = 9

function emptyMemberRow(position = 'Member'): MemberFormRow {
  return {
    rowId: crypto.randomUUID(),
    position,
    fullName: '',
    birthdate: '',
    regStatus: 'new',
    beneficiary: ''
  }
}

// Every one of the 3 fixed positions gets a row (existing or blank), in the printed form's own
// order, then the remaining "Member" rows pad out to MEMBER_ROW_COUNT — same shape as Barangay
// Committee's own withFixedPositionRows. A registration that already has MORE than 9 Member
// entries (an older filing saved back when this was an open-ended list) keeps every one of
// them — this only ever adds blanks, never truncates real data.
function withFixedPositionRows(members: RegistrationMember[]): MemberFormRow[] {
  const used = new Set<number>()
  const fixedRows: MemberFormRow[] = FIXED_GUILD_POSITIONS.map((position) => {
    const idx = members.findIndex(
      (m, i) => !used.has(i) && m.position.trim().toLowerCase() === position.toLowerCase()
    )
    if (idx === -1) return emptyMemberRow(position)
    used.add(idx)
    return { ...members[idx], rowId: crypto.randomUUID() }
  })
  const extraRows = members
    .filter((_, i) => !used.has(i))
    .map((m) => ({ ...m, rowId: crypto.randomUUID() }))
  const blankRows = Array.from({ length: Math.max(0, MEMBER_ROW_COUNT - extraRows.length) }, () =>
    emptyMemberRow()
  )
  return [...fixedRows, ...extraRows, ...blankRows]
}

export function useTrefoilGuildRegistrationForm() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { id } = useParams<{ id: string }>()
  const toast = useToast()
  const { hasPermission } = usePermissions()
  const canManage = hasPermission('manage:trefoilGuild')

  const isNew = id === 'new'
  // Select the raw, referentially-stable array once and derive with useMemo below — see
  // useTroopRegistrationForm.ts's identical comment for why (Zustand selector infinite-loop
  // pitfall).
  const registrations = useTrefoilGuildRegistrationStore((s) => s.registrations)
  const existing = useMemo(() => registrations.find((r) => r.id === id), [registrations, id])
  const addRegistration = useTrefoilGuildRegistrationStore((s) => s.addRegistration)
  const updateRegistration = useTrefoilGuildRegistrationStore((s) => s.updateRegistration)
  const addGuild = useTrefoilGuildStore((s) => s.addGuild)
  const updateGuild = useTrefoilGuildStore((s) => s.updateGuild)
  const addMember = useTrefoilGuildStore((s) => s.addMember)
  const members = useTrefoilGuildStore((s) => s.members)
  const guilds = useTrefoilGuildStore((s) => s.guilds)
  const startMonth = useOrgSettingsStore((s) => s.membershipYearStartMonth)

  const [seeded, setSeeded] = useState(false)
  // There's no standalone Guilds list to pick an existing Trefoil Guild from anymore — this
  // field IS the lookup, same "type it, match or create" pattern as Barangay Committee's own
  // committee name. Typing a name that matches an existing guild resolves `guild` below (a
  // re-registration); typing one that matches nothing leaves `guild` undefined, and Save creates
  // a brand new guild from whatever's been typed into this form.
  const [guildName, setGuildName] = useState('')
  const guildId = isNew ? '' : (existing?.trefoilGuildId ?? '')
  const guild = useMemo(() => {
    if (!isNew) return guilds.find((g) => g.id === guildId)
    const q = guildName.trim().toLowerCase()
    if (!q) return undefined
    return guilds.find((g) => g.name.trim().toLowerCase() === q)
  }, [guilds, isNew, guildId, guildName])
  const priorRegistrationsForGuild = useMemo(
    () => (isNew && guild ? registrations.filter((r) => r.trefoilGuildId === guild.id) : []),
    [registrations, isNew, guild]
  )
  /** Existing guilds' names, for the name field's own suggestions. */
  const guildNameOptions = useMemo(
    () =>
      guilds
        .filter((g) => g.isActive)
        .map((g) => g.name)
        .sort((a, b) => a.localeCompare(b)),
    [guilds]
  )

  // The linked guild's own header fields — edited here (there's no separate Guilds page
  // anymore) and persisted via addGuild/updateGuild alongside the registration on Save.
  /** The form's "Trefoil Guild Number" — picked from the Council's districts, so it doubles as
   *  this guild's own `district` (what the Membership Status Report groups it under), same as
   *  Barangay Committee's own District Committee Number. */
  const [guildNumber, setGuildNumber] = useState('')
  const [guildAddress, setGuildAddress] = useState('')
  const [guildTelNo, setGuildTelNo] = useState('')
  const [guildEmail, setGuildEmail] = useState('')
  const [controlNo, setControlNo] = useState('')
  const [series, setSeries] = useState('')
  const [schoolYear, setSchoolYear] = useState('')
  const [dateApplied, setDateApplied] = useState('')
  const [registrationStatus, setRegistrationStatus] = useState<'new' | 're-registered'>('new')
  const [memberRows, setMemberRows] = useState<MemberFormRow[]>([])
  const [submittedByName, setSubmittedByName] = useState('')
  const [submittedByDate, setSubmittedByDate] = useState('')
  // The saved/default remittance — its three amount lines and total are recomputed from the
  // member headcount below (`remittance`), so only its other fields (e.g. memberFeePerMember)
  // actually carry through from here.
  const [savedRemittance, setRemittance] = useState<RegistrationRemittance>(emptyRemittance())
  const [tgGroupFee, setTgGroupFee] = useState('200.00')
  const [orNo, setOrNo] = useState('')
  const [orDate, setOrDate] = useState('')
  const [dccrNo, setDccrNo] = useState('')
  const [dateOfDeposit, setDateOfDeposit] = useState('')
  const [branchCode, setBranchCode] = useState('')
  const [adultsFrom, setAdultsFrom] = useState('')
  const [adultsTo, setAdultsTo] = useState('')
  const [idCardSeriesYear, setIdCardSeriesYear] = useState('')
  const [processedByName, setProcessedByName] = useState('')
  const [approvedByName, setApprovedByName] = useState('')

  // Seeds once the frozen record is actually available (editing an existing registration).
  // Guarded by `seeded` so it never re-runs and clobbers in-progress edits once the form is live.
  useEffect(() => {
    if (seeded) return
    if (!isNew && existing) {
      setControlNo(existing.controlNo ?? '')
      setSeries(existing.series ?? '')
      setSchoolYear(existing.schoolYear)
      setDateApplied(existing.dateApplied)
      setRegistrationStatus(existing.registrationStatus)
      setMemberRows(withFixedPositionRows(existing.members))
      setSubmittedByName(existing.submittedByName)
      setSubmittedByDate(existing.submittedByDate ?? '')
      setRemittance(existing.remittance)
      setTgGroupFee(existing.tgGroupFee != null ? String(existing.tgGroupFee) : '200.00')
      setOrNo(existing.orNo ?? '')
      setOrDate(existing.orDate ?? '')
      setDccrNo(existing.dccrNo ?? '')
      setDateOfDeposit(existing.dateOfDeposit ?? '')
      setBranchCode(existing.branchCode ?? '')
      setAdultsFrom(existing.cardsIssued.adultsFrom ?? '')
      setAdultsTo(existing.cardsIssued.adultsTo ?? '')
      setIdCardSeriesYear(existing.idCardSeriesYear ?? '')
      setProcessedByName(existing.processedByName ?? '')
      setApprovedByName(existing.approvedByName ?? '')
      setSeeded(true)
    }
  }, [seeded, isNew, existing])

  // Editing: the guild's own fields come straight off its record — seeded separately from the
  // registration above, once that record has actually loaded (the two stores hydrate on their
  // own), and only the first time, so in-progress edits are never clobbered.
  const seededGuildId = useRef<string | undefined>(undefined)
  useEffect(() => {
    if (isNew || !guild || seededGuildId.current === guild.id) return
    seededGuildId.current = guild.id
    setGuildName(guild.name)
    setGuildNumber(guild.district || guild.guildNumber || '')
    setGuildAddress(guild.address ?? '')
    setGuildTelNo(guild.telNo ?? '')
    setGuildEmail(guild.email ?? '')
  }, [isNew, guild])

  // For a NEW registration, whenever the typed name resolves to a different existing guild (a
  // re-registration), load that guild's saved info + its active roster into the rest of the
  // form — same ref-keyed-on-id pattern as Barangay Committee's own lastAutoSeededCommitteeId,
  // so retyping the SAME name on every keystroke doesn't re-run and clobber other in-progress
  // edits. Leaves everything alone when nothing matches — that's the brand-new-guild case, where
  // the user types these fields in fresh.
  const lastAutoSeededGuildId = useRef<string | undefined>(undefined)
  useEffect(() => {
    if (!isNew) return
    if (!guild) {
      lastAutoSeededGuildId.current = undefined
      return
    }
    if (guild.id === lastAutoSeededGuildId.current) return
    lastAutoSeededGuildId.current = guild.id
    setGuildNumber(guild.district || guild.guildNumber || '')
    setGuildAddress(guild.address ?? '')
    setGuildTelNo(guild.telNo ?? '')
    setGuildEmail(guild.email ?? '')
    setSchoolYear(getMembershipYearLabel(startMonth))
    setDateApplied(todayLocalIso())
    setRegistrationStatus(priorRegistrationsForGuild.length > 0 ? 're-registered' : 'new')
    const roster = members.filter((m) => m.trefoilGuildId === guild.id && m.isActive)
    setMemberRows(
      withFixedPositionRows(
        roster.map((m) => ({
          memberId: m.id,
          position: m.position,
          fullName: m.fullName,
          birthdate: m.birthdate,
          regStatus: m.lastRegistrationStatus ?? 'new',
          beneficiary: m.beneficiary
        }))
      )
    )
  }, [isNew, guild, priorRegistrationsForGuild.length, members, startMonth])

  // A brand new guild name (isNew, nothing matched yet) still wants sensible defaults instead of
  // sitting blank — same School Year/Date Applied a matched guild gets above, plus the same 3
  // fixed position rows. Runs once.
  const [newDefaultsSet, setNewDefaultsSet] = useState(false)
  useEffect(() => {
    if (!isNew || newDefaultsSet) return
    setSchoolYear(getMembershipYearLabel(startMonth))
    setDateApplied(todayLocalIso())
    setMemberRows(withFixedPositionRows([]))
    setNewDefaultsSet(true)
  }, [isNew, newDefaultsSet, startMonth])

  // The Group Fee is once a school year. A guild filing again in a School Year it already
  // filed for (to add members) paid it on that first filing, so it starts blank, and goes back
  // to the standard rate once the name or School Year moves off it. Changed only when that
  // answer changes, so a fee typed in by hand stays.
  const filedThisSchoolYear = priorRegistrationsForGuild.some(
    (r) => r.schoolYear === schoolYear.trim()
  )
  const lastFiledThisSchoolYear = useRef(false)
  useEffect(() => {
    if (!isNew || filedThisSchoolYear === lastFiledThisSchoolYear.current) return
    lastFiledThisSchoolYear.current = filedThisSchoolYear
    setTgGroupFee(filedThisSchoolYear ? '' : '200.00')
  }, [isNew, filedThisSchoolYear])

  // No addMemberRow/removeMemberRow — this is a fixed 12-row page (3 positions + 9 Member
  // slots, see MEMBER_ROW_COUNT above), just rows to fill in.
  function updateMemberRow(rowId: string, patch: Partial<MemberFormRow>) {
    setMemberRows((prev) => prev.map((m) => (m.rowId === rowId ? { ...m, ...patch } : m)))
  }

  // Re-Reg/New headcounts for the "Members" remittance line — the printed form's own blanks
  // for these are just for hand-counting off the roster above; here they're always derived
  // live from memberRows rather than tracked as separate stored fields, so they can never
  // drift out of sync with who's actually on the filing.
  const memberCounts = useMemo(() => {
    let reReg = 0
    let newCount = 0
    for (const m of memberRows) {
      if (!m.fullName.trim()) continue
      if (m.regStatus === 're-reg') reReg++
      else newCount++
    }
    return { reReg, new: newCount }
  }, [memberRows])

  // The Members fee, Program Development Fund, and Mutual Assistance Fund lines are computed
  // from the member headcount at their own per-member rates (see remittanceForHeadcount), never
  // typed — so they always match who's actually on the filing. "Total Remittance" is A + B + C
  // only, matching the printed form; the T.G. Group Fee is a separate, council-retained figure
  // tracked in its own field (tgGroupFee), not folded in here.
  const remittance = useMemo(
    () => remittanceForHeadcount(savedRemittance, memberCounts.reReg + memberCounts.new),
    [savedRemittance, memberCounts]
  )

  function handleSave() {
    if (!canManage) return
    if (!isNew && !existing) return
    if (!guildName.trim() || !schoolYear.trim()) {
      toast.error(t('trefoilGuildRegistration.toast.validationRequired'))
      return
    }

    // No standalone Guilds list to create/edit a guild from anymore — this form does both at
    // once. `guild` resolved (the typed name matched an existing record): update it. Nothing
    // resolved: this name is new, so create the guild record right here, using whatever's been
    // typed into this form. The Trefoil Guild Number picked here IS one of the Council's
    // districts — mirrored into `district` for the Membership Status Report's own grouping; a
    // legacy free-typed number that isn't keeps whatever district the guild already had.
    const number = guildNumber.trim()
    const guildPatch = {
      name: guildName.trim(),
      guildNumber: number || undefined,
      address: guildAddress.trim() || undefined,
      telNo: guildTelNo.trim() || undefined,
      email: guildEmail.trim() || undefined,
      region: orgHeader.region,
      council: orgHeader.council,
      district: (ILOCOS_SUR_DISTRICTS as readonly string[]).includes(number)
        ? number
        : guild?.district
    }
    const resolvedGuildId = guild?.id ?? crypto.randomUUID()
    if (guild) {
      updateGuild(guild.id, guildPatch)
    } else {
      addGuild({ id: resolvedGuildId, ...guildPatch, isActive: true })
    }

    // Any member row typed in fresh (no memberId) becomes a real roster entry too — filing a
    // registration is how membership actually gets recorded, so the roster and this filing
    // never drift apart. Existing links are left untouched.
    const resolvedMembers: RegistrationMember[] = memberRows
      .filter((m) => m.fullName.trim())
      .map((m) => {
        if (m.memberId) {
          const { rowId: _rowId, ...rest } = m
          return rest
        }
        const newMemberId = crypto.randomUUID()
        addMember({
          id: newMemberId,
          trefoilGuildId: resolvedGuildId,
          position: m.position,
          fullName: m.fullName.trim(),
          birthdate: m.birthdate,
          beneficiary: m.beneficiary,
          lastRegistrationStatus: m.regStatus,
          payments: [],
          isActive: true
        })
        return {
          memberId: newMemberId,
          position: m.position,
          fullName: m.fullName.trim(),
          birthdate: m.birthdate,
          regStatus: m.regStatus,
          beneficiary: m.beneficiary
        }
      })

    const payload: Omit<TrefoilGuildRegistration, 'id' | 'createdAt' | 'updatedAt'> = {
      trefoilGuildId: resolvedGuildId,
      controlNo: controlNo.trim() || undefined,
      series: series.trim() || undefined,
      schoolYear: schoolYear.trim(),
      dateApplied,
      registrationStatus,
      members: resolvedMembers,
      submittedByName: submittedByName.trim(),
      submittedByDate: submittedByDate || undefined,
      remittance,
      tgGroupFee: tgGroupFee.trim() ? parseFloat(tgGroupFee) : undefined,
      orNo: orNo.trim() || undefined,
      orDate: orDate || undefined,
      dccrNo: dccrNo.trim() || undefined,
      dateOfDeposit: dateOfDeposit || undefined,
      branchCode: branchCode.trim() || undefined,
      cardsIssued: {
        adultsFrom: adultsFrom.trim() || undefined,
        adultsTo: adultsTo.trim() || undefined
      },
      idCardSeriesYear: idCardSeriesYear.trim() || undefined,
      processedByName: processedByName.trim() || undefined,
      approvedByName: approvedByName.trim() || undefined
    }

    const now = new Date().toISOString()
    const registrationId = isNew ? crypto.randomUUID() : (existing?.id ?? crypto.randomUUID())
    const fullRegistration: TrefoilGuildRegistration = {
      id: registrationId,
      ...payload,
      linkedVoucherId: existing?.linkedVoucherId,
      createdAt: isNew ? now : (existing?.createdAt ?? now),
      updatedAt: now
    }

    if (isNew) {
      addRegistration(fullRegistration)
      toast.success(t('trefoilGuildRegistration.toast.created'))
    } else {
      updateRegistration(registrationId, fullRegistration)
      toast.success(t('trefoilGuildRegistration.toast.updated'))
    }

    navigate('/trefoil-guild')
  }

  return {
    canManage,
    isNew,
    guild,
    guildName,
    setGuildName,
    guildNameOptions,
    guildNumber,
    setGuildNumber,
    guildAddress,
    setGuildAddress,
    guildTelNo,
    setGuildTelNo,
    guildEmail,
    setGuildEmail,
    controlNo,
    setControlNo,
    series,
    setSeries,
    schoolYear,
    setSchoolYear,
    dateApplied,
    setDateApplied,
    registrationStatus,
    setRegistrationStatus,
    memberRows,
    updateMemberRow,
    submittedByName,
    setSubmittedByName,
    submittedByDate,
    setSubmittedByDate,
    remittance,
    memberCounts,
    tgGroupFee,
    setTgGroupFee,
    orNo,
    setOrNo,
    orDate,
    setOrDate,
    dccrNo,
    setDccrNo,
    dateOfDeposit,
    setDateOfDeposit,
    branchCode,
    setBranchCode,
    adultsFrom,
    setAdultsFrom,
    adultsTo,
    setAdultsTo,
    idCardSeriesYear,
    setIdCardSeriesYear,
    processedByName,
    setProcessedByName,
    approvedByName,
    setApprovedByName,
    handleSave
  }
}
