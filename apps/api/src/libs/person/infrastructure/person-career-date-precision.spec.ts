import { BadRequestException } from '@nestjs/common'

import { PersonPrismaRepository } from './person.prisma.repository'

const stamps = { id: 'edu', createdAt: new Date(0), updatedAt: new Date(0) }

/** 학력·경력 날짜 정밀도 — 저장 값과 순서 검사만 본다(DB 없이) */
function setup(current: Record<string, unknown> | null = null) {
  const personEducation = {
    create: jest.fn(async ({ data }: any) => ({ ...stamps, ...data })),
    update: jest.fn(async ({ data }: any) => ({ ...stamps, ...data })),
    findUnique: jest.fn(async () => current),
  }
  const repository = Object.create(PersonPrismaRepository.prototype) as PersonPrismaRepository
  Object.assign(repository, { prisma: { personEducation } })
  return { repository, personEducation }
}

const base = { personId: 'person', organizationId: 'school' }

describe('학력·경력 날짜 정밀도', () => {
  it('연도만 아는 날짜를 정밀도와 함께 저장하고 응답에도 싣는다', async () => {
    const { repository, personEducation } = setup()
    const saved = await repository.addEducation({
      ...base,
      startDate: '1950-03-01',
      startDatePrecision: 'month',
      endDate: '1950-01-01',
      endDatePrecision: 'year',
    } as any)
    expect(personEducation.create.mock.calls[0][0].data).toMatchObject({
      startDatePrecision: 'month',
      endDatePrecision: 'year',
    })
    expect(saved).toMatchObject({ startDatePrecision: 'month', endDatePrecision: 'year' })
  })

  it('아는 데까지 견주어도 앞서면 거절한다', async () => {
    const { repository } = setup()
    await expect(
      repository.addEducation({
        ...base,
        startDate: '1950-03-01',
        startDatePrecision: 'month',
        endDate: '1949-01-01',
        endDatePrecision: 'year',
      } as any),
    ).rejects.toBeInstanceOf(BadRequestException)
  })

  it('날짜만 바꾸면 옛 정밀도를 지우고, 날짜를 안 보내면 그대로 둔다', async () => {
    const { repository, personEducation } = setup({
      startDate: new Date('1950-01-01'),
      startDatePrecision: 'year',
      endDate: null,
      endDatePrecision: null,
    })
    await repository.updateEducation('edu', { startDate: '1951-04-09' } as any)
    expect(personEducation.update.mock.calls[0][0].data.startDatePrecision).toBeNull()
    await repository.updateEducation('edu', { major: '물리학' } as any)
    expect(personEducation.update.mock.calls[1][0].data).toEqual({ major: '물리학' })
  })

  it('한쪽만 고칠 때 저장된 쪽의 정밀도로 순서를 본다', async () => {
    const { repository } = setup({
      startDate: new Date('1950-01-01'),
      startDatePrecision: 'year',
    })
    await expect(
      repository.updateEducation('edu', { endDate: '1950-06-01', endDatePrecision: 'month' } as any),
    ).resolves.toBeDefined()
  })
})
