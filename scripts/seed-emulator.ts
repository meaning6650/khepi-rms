/**
 * 에뮬레이터 전용 견본 데이터 넣기 (실제 Firebase 프로젝트에는 연결 안 됨)
 * 사용: npm.cmd run emulators (다른 창) → npm.cmd run seed:emulator
 * 권한 목록: 관리자 admin@khepi.or.kr / 편집자 editor@khepi.or.kr / 열람자 viewer@khepi.or.kr
 */
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc, writeBatch } from 'firebase/firestore';
import { SAMPLE_COMMITTEES, SAMPLE_PROJECTS } from '../tests/fixtures/sample';

const PROJECT_ID = 'demo-khepi-rms'; // demo- 접두어: 에뮬레이터 전용 (실제 프로젝트 접근 불가)

async function main() {
  const env = await initializeTestEnvironment({ projectId: PROJECT_ID, firestore: { host: '127.0.0.1', port: 8080 } });
  await env.clearFirestore();
  const at = new Date().toISOString();
  const stamp = { importedAt: at, importedBy: 'sample', updatedAt: at, updatedBy: 'sample' };
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'config/access'), {
      admins: ['admin@khepi.or.kr'], editors: ['editor@khepi.or.kr'], viewers: ['viewer@khepi.or.kr'], membersPrivateEnabled: false,
    });
    const batch = writeBatch(db);
    for (const [id, d] of Object.entries(SAMPLE_PROJECTS)) batch.set(doc(db, 'projects', id), { ...d, ...stamp });
    for (const c of ['research', 'irb'] as const) {
      const data = SAMPLE_COMMITTEES[c];
      batch.set(doc(db, 'committees', c), { name: c === 'research' ? '연구심의위원회' : '기관생명윤리위원회', ...stamp });
      data.members.forEach((m, i) => batch.set(doc(db, 'committees', c, 'members', `m${String(i + 1).padStart(3, '0')}`), { ...m, ...stamp }));
      data.meetings.forEach(({ id, ...m }) => batch.set(doc(db, 'committees', c, 'meetings', id), { ...m, ...stamp }));
      data.reviews.forEach((r, i) => batch.set(doc(db, 'committees', c, 'reviews', `r${String(i + 1).padStart(4, '0')}`), { ...r, ...stamp }));
    }
    await batch.commit();
  });
  await env.cleanup();
  console.log(`견본 데이터 저장: 과제 ${Object.keys(SAMPLE_PROJECTS).length}건 / 위원회 2개 (에뮬레이터 ${PROJECT_ID})`);
}

void main();
