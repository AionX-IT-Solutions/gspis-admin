import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useToast } from '@/app/hooks/useToast'
import { usePermissions } from '@/app/hooks/usePermissions'
import { useOrgSettingsStore } from '@/app/store/orgSettings.store'
import { getMembershipYearLabel } from '@/features/troops/lib/membershipYear'
import { todayLocalIso } from '@/shared/lib/utils'
import { useOavfStore } from '../store/oavf.store'
import { useOavfMemberStore } from '../store/oavfMember.store'
import type { OavfCivilStatus, OavfMember, OavfSex } from '../types/oavfMember.types'
import { OAVF_POSITIONS, type OavfPosition, type OavfRegistration } from '../types/oavf.types'

// Full-page paper replica of the printed OAVF/Career Woman Registration Form — mirrors
// useDistrictCommitteeRegistrationForm.ts's "the form IS the lookup, match or create" pattern,
// adapted for a module with no roster: the applicant's own Last Name/First Name (not a
// committee name) is the lookup key, and there's no separate Members tab to edit a profile
// from any more — this page edits the OavfMember profile fields and the OavfRegistration
// filing fields together, exactly like the printed form combines them onto one page.
export function useOavfRegistrationForm() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { id } = useParams<{ id: string }>()
  const toast = useToast()
  const { hasPermission } = usePermissions()
  const canManage = hasPermission('manage:oavf')
  const startMonth = useOrgSettingsStore((s) => s.membershipYearStartMonth)

  const isNew = id === 'new'
  const registrations = useOavfStore((s) => s.registrations)
  const existing = useMemo(() => registrations.find((r) => r.id === id), [registrations, id])
  const addRegistration = useOavfStore((s) => s.addRegistration)
  const updateRegistration = useOavfStore((s) => s.updateRegistration)
  const members = useOavfMemberStore((s) => s.members)
  const addMember = useOavfMemberStore((s) => s.addMember)
  const updateMember = useOavfMemberStore((s) => s.updateMember)

  const [seeded, setSeeded] = useState(false)

  // Profile fields (OavfMember) — editable here now, same "this field IS the lookup" pattern
  // as DistrictCommittee's own committeeName, just keyed on two fields instead of one. A typed
  // (lastName, firstName) pair that matches an existing member resolves `member` below (a
  // re-registration); one that matches nothing leaves `member` undefined, and Save creates a
  // brand new member from whatever's been typed into this page.
  const [lastName, setLastName] = useState('')
  const [firstName, setFirstName] = useState('')
  const [middleInitial, setMiddleInitial] = useState('')
  const [civilStatus, setCivilStatus] = useState<OavfCivilStatus | ''>('')
  const [sex, setSex] = useState<OavfSex | ''>('')
  const [birthdate, setBirthdate] = useState('')
  const [mobileNo, setMobileNo] = useState('')
  const [email, setEmail] = useState('')
  const [homeAddress, setHomeAddress] = useState('')
  const [religion, setReligion] = useState('')
  const [educationalAttainment, setEducationalAttainment] = useState('')
  const [profession, setProfession] = useState('')
  const [occupation, setOccupation] = useState('')
  const [interests, setInterests] = useState('')
  const [otherOrgAffiliated, setOtherOrgAffiliated] = useState('')
  const [beneficiary, setBeneficiary] = useState('')
  const [beneficiaryContactNo, setBeneficiaryContactNo] = useState('')
  const [council, setCouncil] = useState('')
  const [region, setRegion] = useState('')
  const [district, setDistrict] = useState('')

  // Filing fields (OavfRegistration).
  const [controlNo, setControlNo] = useState('')
  const [series, setSeries] = useState('')
  const [schoolYear, setSchoolYear] = useState('')
  const [dateApplied, setDateApplied] = useState('')
  const [wasGirlScout, setWasGirlScout] = useState(false)
  const [gsRegion, setGsRegion] = useState('')
  const [gsCouncil, setGsCouncil] = useState('')
  const [dateLastRegistered, setDateLastRegistered] = useState('')
  const [gsPosition, setGsPosition] = useState<OavfPosition | ''>('')

  // Payment fields — editable directly on this page too now, same blank-fill-in treatment as
  // every other field here, alongside (not replacing) the Payments module's own "Record
  // Payment" flow, which still is the only path that prints/reprints an actual receipt and
  // keeps the Council-share figure in step with Amount. Left blank on a new filing regardless
  // of whether the Last Name/First Name match an existing applicant — unlike the profile
  // fields above, a payment is per-filing, not carried over from a past school year's.
  const [membershipFeeTotal, setMembershipFeeTotal] = useState('')
  const [arNumber, setArNumber] = useState('')
  const [arDate, setArDate] = useState('')
  const [processedByName, setProcessedByName] = useState('')

  const memberId = isNew ? '' : (existing?.oavfMemberId ?? '')
  const member = useMemo(() => {
    if (!isNew) return members.find((m) => m.id === memberId)
    const ln = lastName.trim().toLowerCase()
    const fn = firstName.trim().toLowerCase()
    if (!ln || !fn) return undefined
    return members.find(
      (m) => m.lastName.trim().toLowerCase() === ln && m.firstName.trim().toLowerCase() === fn
    )
  }, [members, isNew, memberId, lastName, firstName])

  // Seeds once the frozen registration + its linked member are actually available (editing an
  // existing registration). Guarded by `seeded` so it never re-runs and clobbers in-progress
  // edits once the form is live.
  useEffect(() => {
    if (seeded) return
    if (!isNew && existing) {
      const m = members.find((mb) => mb.id === existing.oavfMemberId)
      if (m) {
        setLastName(m.lastName)
        setFirstName(m.firstName)
        setMiddleInitial(m.middleInitial)
        setCivilStatus(m.civilStatus)
        setSex(m.sex)
        setBirthdate(m.birthdate)
        setMobileNo(m.mobileNo)
        setEmail(m.email)
        setHomeAddress(m.homeAddress)
        setReligion(m.religion)
        setEducationalAttainment(m.educationalAttainment)
        setProfession(m.profession)
        setOccupation(m.occupation)
        setInterests(m.interests)
        setOtherOrgAffiliated(m.otherOrgAffiliated)
        setBeneficiary(m.beneficiary)
        setBeneficiaryContactNo(m.beneficiaryContactNo)
        setCouncil(m.council)
        setRegion(m.region)
        setDistrict(m.district ?? '')
      }
      setControlNo(existing.controlNo ?? '')
      setSeries(existing.series ?? '')
      setSchoolYear(existing.schoolYear)
      setDateApplied(existing.dateApplied)
      setWasGirlScout(existing.wasGirlScout)
      setGsRegion(existing.gsRegion)
      setGsCouncil(existing.gsCouncil)
      setDateLastRegistered(existing.dateLastRegistered)
      setGsPosition(existing.gsPosition)
      setMembershipFeeTotal(existing.membershipFeeTotal ? String(existing.membershipFeeTotal) : '')
      setArNumber(existing.arNumber ?? '')
      setArDate(existing.arDate ?? '')
      setProcessedByName(existing.processedByName ?? '')
      setSeeded(true)
    }
  }, [seeded, isNew, existing, members])

  // For a NEW registration, whenever the typed (Last Name, First Name) resolves to a different
  // existing member (a re-registration), load that member's saved profile into the rest of the
  // form — same ref-keyed-on-id pattern as useTroopRegistrationForm.ts's
  // lastAutoSeededTroopId/useDistrictCommitteeRegistrationForm.ts's lastAutoSeededCommitteeId,
  // so retyping the SAME name on every keystroke doesn't re-run and clobber other in-progress
  // edits. Leaves everything alone when nothing matches — that's the brand-new-applicant case,
  // where the user types the whole profile in fresh.
  const lastAutoSeededMemberId = useRef<string | undefined>(undefined)
  useEffect(() => {
    if (!isNew) return
    if (!member) {
      lastAutoSeededMemberId.current = undefined
      return
    }
    if (member.id === lastAutoSeededMemberId.current) return
    lastAutoSeededMemberId.current = member.id
    setMiddleInitial(member.middleInitial)
    setCivilStatus(member.civilStatus)
    setSex(member.sex)
    setBirthdate(member.birthdate)
    setMobileNo(member.mobileNo)
    setEmail(member.email)
    setHomeAddress(member.homeAddress)
    setReligion(member.religion)
    setEducationalAttainment(member.educationalAttainment)
    setProfession(member.profession)
    setOccupation(member.occupation)
    setInterests(member.interests)
    setOtherOrgAffiliated(member.otherOrgAffiliated)
    setBeneficiary(member.beneficiary)
    setBeneficiaryContactNo(member.beneficiaryContactNo)
    setCouncil(member.council)
    setRegion(member.region)
    setDistrict(member.district ?? '')
    setSchoolYear(getMembershipYearLabel(startMonth))
    setDateApplied(todayLocalIso())
  }, [isNew, member, startMonth])

  // A brand new applicant (isNew, nothing matched yet) still wants sensible defaults instead of
  // sitting blank — same School Year/Date Applied a matched member gets above. Runs once, same
  // "only while nothing's been typed yet" guard as the existing-registration effect's `seeded`.
  const [newDefaultsSet, setNewDefaultsSet] = useState(false)
  useEffect(() => {
    if (!isNew || newDefaultsSet) return
    setSchoolYear(getMembershipYearLabel(startMonth))
    setDateApplied(todayLocalIso())
    setNewDefaultsSet(true)
  }, [isNew, newDefaultsSet, startMonth])

  function handleSave() {
    if (!canManage) return
    if (!isNew && !existing) return
    if (!lastName.trim() || !firstName.trim()) {
      toast.error(t('oavf.toast.missingFields'))
      return
    }
    if (!schoolYear.trim()) {
      toast.error(t('oavf.registration.toast.schoolYearRequired'))
      return
    }

    // No standalone Members list to create/edit an applicant from any more — this form does
    // both at once. `member` resolved (the typed name matched an existing record): update it,
    // same fields the old Members tab's own modal used to edit. Nothing resolved: this name is
    // new, so create the member record right here, using whatever's been typed into this form.
    const memberPatch: Omit<OavfMember, 'id'> = {
      lastName: lastName.trim(),
      firstName: firstName.trim(),
      middleInitial: middleInitial.trim(),
      civilStatus,
      sex,
      birthdate,
      mobileNo: mobileNo.trim(),
      email: email.trim(),
      homeAddress: homeAddress.trim(),
      religion: religion.trim(),
      educationalAttainment: educationalAttainment.trim(),
      profession: profession.trim(),
      occupation: occupation.trim(),
      interests: interests.trim(),
      otherOrgAffiliated: otherOrgAffiliated.trim(),
      beneficiary: beneficiary.trim(),
      beneficiaryContactNo: beneficiaryContactNo.trim(),
      council: council.trim(),
      region: region.trim(),
      district: district || undefined,
      isActive: member?.isActive ?? true
    }
    const resolvedMemberId = member ? member.id : addMember(memberPatch)
    if (member) updateMember(member.id, memberPatch)

    const payload: Omit<OavfRegistration, 'id' | 'createdAt' | 'createdBy'> = {
      oavfMemberId: resolvedMemberId,
      controlNo: controlNo.trim() || undefined,
      series: series.trim() || undefined,
      schoolYear: schoolYear.trim(),
      dateApplied,
      // Always saved as typed, regardless of wasGirlScout — these fields are always visible
      // and editable on the form now (a paper form has no conditional fields), so silently
      // discarding them under "No" would just be invisible data loss.
      wasGirlScout,
      gsRegion: gsRegion.trim(),
      gsCouncil: gsCouncil.trim(),
      dateLastRegistered,
      gsPosition,
      membershipFeeTotal: parseFloat(membershipFeeTotal) || 0,
      // Not editable here — only "Record Payment" (Payments module) computes/changes this, so
      // it always keeps whatever that flow last set it to.
      membershipFeeCouncilShare: existing?.membershipFeeCouncilShare ?? 0,
      arNumber: arNumber.trim(),
      arDate,
      processedByName: processedByName.trim(),
      linkedVoucherId: existing?.linkedVoucherId,
      receipt: existing?.receipt,
      councilShareReceipt: existing?.councilShareReceipt
    }

    if (isNew) {
      addRegistration(payload)
      toast.success(t('oavf.registration.toast.created'))
    } else if (existing) {
      updateRegistration(existing.id, payload)
      toast.success(t('oavf.registration.toast.updated'))
    }

    navigate('/oavf')
  }

  return {
    canManage,
    isNew,
    member,
    lastName,
    setLastName,
    firstName,
    setFirstName,
    middleInitial,
    setMiddleInitial,
    civilStatus,
    setCivilStatus,
    sex,
    setSex,
    birthdate,
    setBirthdate,
    mobileNo,
    setMobileNo,
    email,
    setEmail,
    homeAddress,
    setHomeAddress,
    religion,
    setReligion,
    educationalAttainment,
    setEducationalAttainment,
    profession,
    setProfession,
    occupation,
    setOccupation,
    interests,
    setInterests,
    otherOrgAffiliated,
    setOtherOrgAffiliated,
    beneficiary,
    setBeneficiary,
    beneficiaryContactNo,
    setBeneficiaryContactNo,
    council,
    setCouncil,
    region,
    setRegion,
    district,
    setDistrict,
    controlNo,
    setControlNo,
    series,
    setSeries,
    schoolYear,
    setSchoolYear,
    dateApplied,
    setDateApplied,
    wasGirlScout,
    setWasGirlScout,
    gsRegion,
    setGsRegion,
    gsCouncil,
    setGsCouncil,
    dateLastRegistered,
    setDateLastRegistered,
    gsPosition,
    setGsPosition,
    membershipFeeTotal,
    setMembershipFeeTotal,
    arNumber,
    setArNumber,
    arDate,
    setArDate,
    processedByName,
    setProcessedByName,
    existing,
    handleSave
  }
}

export { OAVF_POSITIONS }
