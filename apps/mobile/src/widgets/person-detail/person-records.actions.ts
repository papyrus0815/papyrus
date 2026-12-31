import { personsApi, tenuresApi } from '@/src/shared/api/endpoints'
import type { CreatePersonPayload, FamilyLinkInput } from '@/src/shared/api/types'
import type { PickedNation } from '@/src/widgets/event-form/nation-picker'

/** 목록에 없던 사람을 올리고 바로 가족으로 잇는다 */
export async function linkNewPerson(
  personId: string,
  newPerson: CreatePersonPayload,
  link: Omit<FamilyLinkInput, 'targetId'>,
) {
  const created = await personsApi.create(newPerson)
  try {
    return await personsApi.linkFamily(personId, { ...link, targetId: created.id })
  } catch (err) {
    // 잇지 못했으면 방금 올린 이름만 덩그러니 남지 않게 거둔다
    await personsApi.remove(created.id).catch(() => undefined)
    throw err
  }
}

/** 그 나라에서만 쓰는 직책을 올리고, 그 직책으로 write를 마친다 */
export async function writeWithNewPosition<Result>(
  nation: PickedNation,
  position: { title: string; positionType: string; isMonarchical: boolean },
  write: (positionId: string) => Promise<Result>,
): Promise<Result> {
  const created = await tenuresApi.createPosition(position)
  try {
    await tenuresApi.scopePosition(created.id, nation)
    return await write(created.id)
  } catch (err) {
    // 적지 못했으면 방금 올린 직책만 덩그러니 남지 않게 거둔다
    await tenuresApi.removePosition(created.id).catch(() => undefined)
    throw err
  }
}
