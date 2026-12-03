import { addDoc, deleteDoc, getDocs, writeBatch } from 'firebase/firestore'
import { db } from '@/firebase/config'
import { userCollection, userDoc } from '@/firebase/dataRoot'
import type { Person, TransactionSplit } from '@/interfaces'

// Personas de "Me deben": users/{uid}/people
const COLLECTION = 'people'

export const getPeopleService = async () => {
  const snapshot = await getDocs(userCollection(COLLECTION))
  return snapshot.docs.map(d => ({ id: d.id, ...d.data() })) as Person[]
}

export const createPersonService = async (person: Omit<Person, 'id'>) => {
  const ref = await addDoc(userCollection(COLLECTION), person)
  return ref.id
}

export const deletePersonService = async (id: string) => {
  await deleteDoc(userDoc(COLLECTION, id))
}

// Cambia el nombre de la persona y el de sus movimientos (préstamos y gastos compartidos)
export const renamePersonService = async (
  id: string,
  name: string,
  loans: string[],
  splits: { id: string; splits: TransactionSplit[] }[]
) => {
  const writes: ((b: ReturnType<typeof writeBatch>) => void)[] = [
    b => b.update(userDoc(COLLECTION, id), { name }),
    ...loans.map(txId => (b: ReturnType<typeof writeBatch>) => b.update(userDoc('transactions', txId), { loanPerson: name })),
    ...splits.map(s => (b: ReturnType<typeof writeBatch>) => b.update(userDoc('transactions', s.id), { splits: s.splits }))
  ]
  for (let i = 0; i < writes.length; i += 450) {
    const batch = writeBatch(db)
    writes.slice(i, i + 450).forEach(w => w(batch))
    await batch.commit()
  }
}
