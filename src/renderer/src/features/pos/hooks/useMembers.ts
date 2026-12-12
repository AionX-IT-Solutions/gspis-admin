import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useSkeletonLoading } from '@/shared/hooks/useSkeletonLoading'
import { usePOSStore } from '../store/pos.store'
import { useToast } from '@/app/hooks/useToast'
import { usePermissions } from '@/app/hooks/usePermissions'
import { openLoyaltyCardPrintWindow } from '../lib/barcode'
import { memberDiscountLabel, memberDiscountPercent } from '../lib/memberDiscount'
import type { Member, MemberDiscountType } from '../types/pos.types'

function emptyForm() {
  return {
    code: '',
    name: '',
    email: '',
    discountType: 'percent' as MemberDiscountType,
    // A percentage or an amount in pesos, whichever discountType says.
    discountValue: 5
  }
}

export function useMembers() {
  const { t } = useTranslation()
  const loading = useSkeletonLoading()
  const toast = useToast()
  const { hasPermission } = usePermissions()
  const canManage = hasPermission('manage:members')
  const members = usePOSStore((s) => s.members)
  const addMember = usePOSStore((s) => s.addMember)
  const updateMember = usePOSStore((s) => s.updateMember)
  const deleteMember = usePOSStore((s) => s.deleteMember)

  const [showForm, setShowForm] = useState(false)
  const [editTarget, setEditTarget] = useState<Member | null>(null)
  const [form, setForm] = useState(emptyForm())
  const [deleteTarget, setDeleteTarget] = useState<Member | null>(null)
  const [printTarget, setPrintTarget] = useState<Member | null>(null)
  const [printQty, setPrintQty] = useState(1)
  const [search, setSearch] = useState('')

  const filteredMembers = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return members
    return members.filter(
      (m) =>
        m.code.toLowerCase().includes(q) ||
        m.name.toLowerCase().includes(q) ||
        (m.email?.toLowerCase().includes(q) ?? false)
    )
  }, [members, search])

  function openAdd() {
    setEditTarget(null)
    setForm(emptyForm())
    setShowForm(true)
  }

  function openEdit(member: Member) {
    setEditTarget(member)
    setForm({
      code: member.code,
      name: member.name,
      email: member.email ?? '',
      discountType: member.discountType ?? 'percent',
      discountValue:
        member.discountType === 'fixed'
          ? (member.discountAmount ?? 0)
          : memberDiscountPercent(member)
    })
    setShowForm(true)
  }

  function handlePrintCard() {
    if (!printTarget) return
    const cards = Array.from({ length: printQty }, () => ({
      code: printTarget.code,
      name: printTarget.name,
      discountLabel: t('members.card.discountLabel', {
        discount: memberDiscountLabel(printTarget)
      })
    }))
    openLoyaltyCardPrintWindow(cards)
    setPrintTarget(null)
  }

  function handleSave() {
    if (!canManage) return
    if (!form.code.trim() || !form.name.trim()) {
      toast.error(t('members.toast.codeNameRequired'))
      return
    }
    const fixed = form.discountType === 'fixed'
    const patch = {
      code: form.code.trim(),
      name: form.name.trim(),
      email: form.email.trim() || undefined,
      discountType: form.discountType,
      discountRate: fixed ? 0 : form.discountValue / 100,
      discountAmount: fixed ? form.discountValue : 0
    }
    if (editTarget) {
      updateMember(editTarget.id, patch)
      toast.success(t('members.toast.memberUpdated', { name: form.name }))
    } else {
      addMember({ id: crypto.randomUUID(), ...patch })
      toast.success(t('members.toast.memberAdded', { name: form.name }))
    }
    setShowForm(false)
    setEditTarget(null)
    setForm(emptyForm())
  }

  function handleConfirmDelete() {
    if (!deleteTarget || !canManage) return
    const deleted = deleteTarget
    deleteMember(deleted.id)
    toast.success(t('members.toast.memberDeleted', { name: deleted.name }), {
      duration: 6000,
      action: { label: t('common.undo'), onClick: () => addMember(deleted) }
    })
    setDeleteTarget(null)
  }

  return {
    loading,
    canManage,
    members: filteredMembers,
    search,
    setSearch,
    showForm,
    setShowForm,
    editTarget,
    openAdd,
    openEdit,
    form,
    setForm,
    handleSave,
    deleteTarget,
    setDeleteTarget,
    handleConfirmDelete,
    printTarget,
    setPrintTarget,
    printQty,
    setPrintQty,
    handlePrintCard
  }
}
