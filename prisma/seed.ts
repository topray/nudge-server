import 'dotenv/config';
import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';
import * as crypto from 'crypto';

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

async function main() {
  console.log('🌱 Seeding database...');

  // Create test user
  const hash = crypto.createHash('sha256').update('test1234').digest('hex');
  const user = await prisma.user.upsert({
    where: { email: 'test@nudge.app' },
    update: {},
    create: {
      email: 'test@nudge.app',
      name: 'Test User',
      password: hash,
    },
  });

  // Create preferences
  await prisma.userPreference.upsert({
    where: { userId: user.id },
    update: {},
    create: { userId: user.id },
  });

  // Create meetings
  const meetings = await Promise.all([
    prisma.meeting.create({ data: { userId: user.id, title: '제품전략 위클리', color: '#6366f1' } }),
    prisma.meeting.create({ data: { userId: user.id, title: '경영진 회의', color: '#ef4444' } }),
    prisma.meeting.create({ data: { userId: user.id, title: '디자인 리뷰', color: '#10b981' } }),
  ]);

  // Create notes with action items
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  const threeDaysAgo = new Date(today);
  threeDaysAgo.setDate(threeDaysAgo.getDate() - 3);

  const note1 = await prisma.meetingNote.create({
    data: {
      meetingId: meetings[0].id,
      date: today,
      content: '# 제품전략 위클리\n\n- Q2 로드맵 확정 필요\n- 신규 피처 우선순위 정리\n- 경쟁사 분석 결과 공유',
    },
  });

  const note2 = await prisma.meetingNote.create({
    data: {
      meetingId: meetings[1].id,
      date: yesterday,
      content: '# 경영진 회의\n\n- 매출 현황 보고\n- 신규 채용 계획 논의\n- 하반기 전략 방향',
    },
  });

  // Create action items
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const nextWeek = new Date(today);
  nextWeek.setDate(nextWeek.getDate() + 5);

  await Promise.all([
    prisma.actionItem.create({
      data: {
        userId: user.id, meetingNoteId: note1.id,
        title: 'Q2 로드맵 초안 작성', type: 'my_task', status: 'in_progress',
        dueDate: tomorrow,
      },
    }),
    prisma.actionItem.create({
      data: {
        userId: user.id, meetingNoteId: note1.id,
        title: '디자인팀에 신규 피처 목업 요청', type: 'follow_up', status: 'pending',
        dueDate: nextWeek, assigneeName: '하루',
      },
    }),
    prisma.actionItem.create({
      data: {
        userId: user.id, meetingNoteId: note2.id,
        title: '경쟁사 분석 리포트 검토', type: 'my_task', status: 'pending',
        dueDate: today,
      },
    }),
    prisma.actionItem.create({
      data: {
        userId: user.id, meetingNoteId: note2.id,
        title: 'HR팀에 채용 JD 확인 요청', type: 'follow_up', status: 'pending',
        dueDate: threeDaysAgo, assigneeName: '김팀장', // overdue!
      },
    }),
    prisma.actionItem.create({
      data: {
        userId: user.id, meetingNoteId: note1.id,
        title: '지난 분기 회고 문서 정리', type: 'my_task', status: 'done',
        completedAt: yesterday,
      },
    }),
  ]);

  console.log('✅ Seed complete! Test account: test@nudge.app / test1234');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
