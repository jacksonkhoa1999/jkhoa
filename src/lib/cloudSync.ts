import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  Announcement,
  AppState,
  Assignment,
  ClassRoom,
  QuestionBankItem,
  StudentRecord,
  VocabSet,
} from '../types';
import { computeStudentAccessKey, createSalt, normalizeUsername } from './accounts';

const ACCESS_KEY_RE = /^[a-f0-9]{64}$/;
const BUNDLE_ID_RE = /^[a-f0-9]{32,64}$/;

export interface StudentAccessPassData {
  ownerId: string;
  studentId: string;
  studentName: string;
  username: string;
  classId: string;
  className: string;
  bundleId: string;
  active: boolean;
}

export interface ClassroomBundleData {
  ownerId: string;
  teacherName: string;
  classes: ClassRoom[];
  vocabSets: VocabSet[];
  assignments: Assignment[];
  announcements: Announcement[];
  questionTopics: string[];
}

export interface CloudStudentAuthResult {
  pass: StudentAccessPassData;
  bundle: ClassroomBundleData | null;
}

/** Recursively strip undefined properties so Firestore writes never fail on optional fields */
function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefined(item)) as unknown as T;
  }
  if (value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    }
    return out as T;
  }
  return value;
}

function clampStr(val: string | undefined, max: number, fallback = ''): string {
  const clean = String(val ?? fallback).trim();
  return (clean || fallback).slice(0, max);
}

function safeDocId(raw: string, prefix: string): string {
  const clean = String(raw || '')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
  return clean || `${prefix}-${Date.now()}`;
}

async function generateBundleId(uid: string): Promise<string> {
  const raw = `bundle-v1:${uid}:${createSalt(16)}:${Date.now()}`;
  const data = new TextEncoder().encode(raw);
  if (typeof globalThis.crypto !== 'undefined' && globalThis.crypto.subtle) {
    const digest = await globalThis.crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  }
  return (createSalt(32) + createSalt(32)).slice(0, 64);
}

/**
 * Step 1: Ensure `/teachers/{uid}` workspace exists in Firestore.
 * Loads cloud classes, students, questions, vocabSets, and assignments,
 * merging with any locally-created items and returning the teacher's bundleId.
 */
export async function ensureAndLoadTeacherWorkspace(
  uid: string,
  displayName: string,
  localState: AppState,
): Promise<{
  bundleId: string;
  mergedPatch: Partial<AppState>;
}> {
  const teacherPath = `teachers/${uid}`;
  const teacherRef = doc(db, 'teachers', uid);

  let bundleId = '';
  let cloudTopics: string[] = [];
  let workspaceExisted = false;

  try {
    const snap = await getDoc(teacherRef);
    if (snap.exists()) {
      workspaceExisted = true;
      const data = snap.data();
      bundleId = typeof data.bundleId === 'string' && BUNDLE_ID_RE.test(data.bundleId) ? data.bundleId : '';
      if (Array.isArray(data.questionTopics)) {
        cloudTopics = data.questionTopics.filter((t): t is string => typeof t === 'string');
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, teacherPath);
  }

  if (!workspaceExisted || !bundleId) {
    bundleId = await generateBundleId(uid);
    const topics = localState.questionTopics.slice(0, 50).map((t) => clampStr(t, 120, 'General'));
    try {
      await setDoc(teacherRef, {
        ownerId: uid,
        displayName: clampStr(displayName, 120, 'Giáo viên'),
        bundleId,
        questionTopics: topics,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, teacherPath);
    }
  }

  // Load subcollections (bounded queries with ownerId filter matching firestore.rules)
  const [cloudClasses, cloudStudents, cloudQuestions, cloudVocabSets, cloudAssignments] =
    await Promise.all([
      loadTeacherSubcollection<ClassRoom>(uid, 'classes', 100),
      loadTeacherSubcollection<StudentRecord>(uid, 'students', 300),
      loadTeacherSubcollection<QuestionBankItem>(uid, 'questions', 300),
      loadTeacherSubcollection<VocabSet>(uid, 'vocabSets', 50),
      loadTeacherSubcollection<Assignment>(uid, 'assignments', 60),
    ]);

  // Merge cloud + local records (preferring cloud versions by id, keeping any unsynced local ones)
  const mergeById = <T extends { id: string }>(cloud: T[], local: T[]): T[] => {
    const map = new Map<string, T>();
    for (const item of local) map.set(item.id, item);
    for (const item of cloud) map.set(item.id, item);
    return Array.from(map.values());
  };

  const mergedClassesRaw = cloudClasses.length > 0 ? mergeById(cloudClasses, localState.classes) : localState.classes;
  const mergedStudents = cloudStudents.length > 0 ? mergeById(cloudStudents, localState.students) : localState.students;
  const mergedClasses = mergedClassesRaw.map((cls) => ({
    ...cls,
    studentCount: mergedStudents.filter((s) => s.classId === cls.id).length,
  }));
  const mergedQuestions =
    cloudQuestions.length > 0 ? mergeById(cloudQuestions, localState.questionBank) : localState.questionBank;
  const mergedVocabSets =
    cloudVocabSets.length > 0 ? mergeById(cloudVocabSets, localState.vocabSets) : localState.vocabSets;
  const mergedAssignments =
    cloudAssignments.length > 0 ? mergeById(cloudAssignments, localState.assignments) : localState.assignments;
  const mergedTopics = Array.from(new Set([...localState.questionTopics, ...cloudTopics])).slice(0, 50);

  const mergedPatch: Partial<AppState> = {
    classes: mergedClasses,
    students: mergedStudents,
    questionBank: mergedQuestions,
    vocabSets: mergedVocabSets,
    assignments: mergedAssignments,
    questionTopics: mergedTopics,
  };

  // Push any local-only records + latest bundle to Firestore so cross-device login works immediately
  const combinedState: AppState = { ...localState, ...mergedPatch };
  await syncWorkspaceSnapshotToCloud(uid, bundleId, displayName, combinedState, {
    existingClassIds: new Set(cloudClasses.map((c) => c.id)),
    existingStudentIds: new Set(cloudStudents.map((s) => s.id)),
    existingVocabIds: new Set(cloudVocabSets.map((v) => v.id)),
    existingAssignmentIds: new Set(cloudAssignments.map((a) => a.id)),
  });

  return { bundleId, mergedPatch };
}

async function loadTeacherSubcollection<T extends { id: string }>(
  uid: string,
  subName: string,
  maxItems: number,
): Promise<T[]> {
  const colPath = `teachers/${uid}/${subName}`;
  try {
    const q = query(
      collection(db, 'teachers', uid, subName),
      where('ownerId', '==', uid),
      limit(maxItems),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      return { ...data, id: d.id } as unknown as T;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

/** Publish the teacher's educational curriculum bundle (classes, vocabSets, assignments, announcements) */
export async function publishClassroomBundle(
  uid: string,
  bundleId: string,
  teacherName: string,
  state: AppState,
): Promise<void> {
  if (!BUNDLE_ID_RE.test(bundleId)) return;
  const bundlePath = `classroomBundles/${bundleId}`;
  const bundleRef = doc(db, 'classroomBundles', bundleId);

  const classesPayload = state.classes.slice(0, 100).map((c) => ({
    id: safeDocId(c.id, 'cls'),
    name: clampStr(c.name, 100, 'Lớp học'),
    description: clampStr(c.description, 300),
    studentCount: Number(c.studentCount) || 0,
    avgScore: Number(c.avgScore) || 0,
    toneIndex: Math.min(10, Math.max(0, Number(c.toneIndex) || 0)),
  }));

  const vocabPayload = state.vocabSets.slice(0, 50).map((s) =>
    stripUndefined({
      id: safeDocId(s.id, 'vs'),
      title: clampStr(s.title, 120, 'Bộ từ vựng'),
      topic: clampStr(s.topic, 120, 'General'),
      partName: clampStr(s.partName, 64, 'Phần 1'),
      hue: Math.min(360, Math.max(0, Number(s.hue) || 210)),
      sortOrder: Math.min(1000, Math.max(0, Number(s.sortOrder) || 0)),
      words: s.words.slice(0, 120),
    }),
  );

  const assignmentsPayload = state.assignments.slice(0, 60).map((a) =>
    stripUndefined({
      id: safeDocId(a.id, 'asg'),
      classId: safeDocId(a.classId, 'cls'),
      title: clampStr(a.title, 160, 'Bài tập'),
      instructions: clampStr(a.instructions, 1000),
      mode: a.mode,
      durationMinutes: Math.min(300, Math.max(1, Number(a.durationMinutes) || 15)),
      dueDateLabel: clampStr(a.dueDateLabel, 64),
      questions: a.questions.slice(0, 80),
      rewardXp: typeof a.rewardXp === 'number' ? Math.min(500, Math.max(15, Math.round(a.rewardXp))) : undefined,
      rewardCoins:
        typeof a.rewardCoins === 'number' ? Math.min(300, Math.max(10, Math.round(a.rewardCoins))) : undefined,
      createdAt: Number(a.createdAt) || Date.now(),
    }),
  );

  const announcementsPayload = state.announcements.slice(0, 50).map((an) => ({
    id: safeDocId(an.id, 'ann'),
    classId: an.classId ? safeDocId(an.classId, 'cls') : null,
    title: clampStr(an.title, 160, 'Thông báo'),
    body: clampStr(an.body, 1000),
    pinned: Boolean(an.pinned),
    createdAt: Number(an.createdAt) || Date.now(),
  }));

  const topicsPayload = state.questionTopics
    .slice(0, 50)
    .map((t) => clampStr(t, 120, 'General'));

  const coreFields = {
    teacherName: clampStr(teacherName, 120, 'Giáo viên'),
    classes: classesPayload,
    vocabSets: vocabPayload,
    assignments: assignmentsPayload,
    announcements: announcementsPayload,
    questionTopics: topicsPayload,
  };

  try {
    const existingSnap = await getDoc(bundleRef);
    if (existingSnap.exists()) {
      await updateDoc(bundleRef, {
        ...coreFields,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(bundleRef, {
        ownerId: uid,
        ...coreFields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, bundlePath);
  }
}

/** Sync a single class document to Firestore */
export async function syncClassToCloud(uid: string, cls: ClassRoom): Promise<void> {
  const id = safeDocId(cls.id, 'cls');
  const path = `teachers/${uid}/classes/${id}`;
  const ref = doc(db, 'teachers', uid, 'classes', id);
  const fields = {
    name: clampStr(cls.name, 100, 'Lớp học'),
    description: clampStr(cls.description, 300),
    toneIndex: Math.min(10, Math.max(0, Number(cls.toneIndex) || 0)),
    avgScore: Math.min(100, Math.max(0, Number(cls.avgScore) || 0)),
  };

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, { ...fields, updatedAt: serverTimestamp() });
    } else {
      await setDoc(ref, {
        ownerId: uid,
        ...fields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteClassFromCloud(uid: string, classId: string): Promise<void> {
  const id = safeDocId(classId, 'cls');
  const path = `teachers/${uid}/classes/${id}`;
  try {
    await deleteDoc(doc(db, 'teachers', uid, 'classes', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/** Sync a StudentRecord + its cryptographic StudentAccessPass to Firestore */
export async function syncStudentToCloud(
  uid: string,
  bundleId: string,
  stu: StudentRecord,
  classes: ClassRoom[],
): Promise<void> {
  const id = safeDocId(stu.id, 'stu');
  const cleanUser = normalizeUsername(stu.username) || 'hocvien';
  const cleanClassId = safeDocId(stu.classId, 'cls');
  const clsName = clampStr(
    classes.find((c) => c.id === stu.classId)?.name || stu.classId,
    120,
    'Lớp học',
  );
  const stuPath = `teachers/${uid}/students/${id}`;
  const stuRef = doc(db, 'teachers', uid, 'students', id);

  try {
    const snap = await getDoc(stuRef);
    if (!snap.exists()) {
      const createPayload: Record<string, unknown> = {
        ownerId: uid,
        name: clampStr(stu.name, 120, 'Học viên'),
        username: cleanUser.slice(0, 64),
        classId: cleanClassId,
        weeklyXp: Math.min(1000000, Math.max(0, Number(stu.weeklyXp) || 0)),
        streak: Math.min(10000, Math.max(0, Number(stu.streak) || 0)),
        avgScore: Math.min(100, Math.max(0, Number(stu.avgScore) || 0)),
        companionSpecies: ['hoalan', 'thuyquy', 'mochac', 'kimmieu'].includes(stu.companionSpecies)
          ? stu.companionSpecies
          : 'hoalan',
        companionStage: Math.min(10, Math.max(1, Number(stu.companionStage) || 1)),
        weakTopic: clampStr(stu.weakTopic, 120, 'Grammar & Tenses'),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (stu.passwordSalt) createPayload.passwordSalt = stu.passwordSalt.slice(0, 64);
      if (stu.passwordHash) createPayload.passwordHash = stu.passwordHash.slice(0, 128);
      if (stu.accessKey && ACCESS_KEY_RE.test(stu.accessKey)) createPayload.accessKey = stu.accessKey;
      if (stu.issuedPassword) createPayload.issuedPassword = stu.issuedPassword.slice(0, 64);
      await setDoc(stuRef, createPayload);
    } else {
      await updateDoc(stuRef, {
        name: clampStr(stu.name, 120, 'Học viên'),
        classId: cleanClassId,
        weakTopic: clampStr(stu.weakTopic, 120, 'Grammar & Tenses'),
        weeklyXp: Math.min(1000000, Math.max(0, Number(stu.weeklyXp) || 0)),
        streak: Math.min(10000, Math.max(0, Number(stu.streak) || 0)),
        avgScore: Math.min(100, Math.max(0, Number(stu.avgScore) || 0)),
        companionSpecies: ['hoalan', 'thuyquy', 'mochac', 'kimmieu'].includes(stu.companionSpecies)
          ? stu.companionSpecies
          : 'hoalan',
        companionStage: Math.min(10, Math.max(1, Number(stu.companionStage) || 1)),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, stuPath);
  }

  // Publish non-enumerable cryptographic StudentAccessPass if accessKey is present
  if (stu.accessKey && ACCESS_KEY_RE.test(stu.accessKey) && BUNDLE_ID_RE.test(bundleId)) {
    await upsertStudentAccessPass(uid, bundleId, stu.accessKey, {
      studentId: id,
      studentName: clampStr(stu.name, 120, 'Học viên'),
      username: cleanUser.slice(0, 64),
      classId: cleanClassId,
      className: clsName,
    });
  }
}

async function upsertStudentAccessPass(
  uid: string,
  bundleId: string,
  accessKey: string,
  info: {
    studentId: string;
    studentName: string;
    username: string;
    classId: string;
    className: string;
  },
): Promise<void> {
  if (!ACCESS_KEY_RE.test(accessKey) || !BUNDLE_ID_RE.test(bundleId)) return;
  const passPath = `studentAccess/${accessKey}`;
  const passRef = doc(db, 'studentAccess', accessKey);
  try {
    const snap = await getDoc(passRef);
    if (snap.exists()) {
      await updateDoc(passRef, {
        studentName: info.studentName,
        classId: info.classId,
        className: info.className,
        bundleId,
        active: true,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(passRef, {
        ownerId: uid,
        studentId: info.studentId,
        studentName: info.studentName,
        username: info.username,
        classId: info.classId,
        className: info.className,
        bundleId,
        active: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, passPath);
  }
}

/** Update a student's password & rotate their cryptographic StudentAccessPass in Firestore */
export async function syncStudentPasswordResetToCloud(
  uid: string,
  bundleId: string,
  stu: StudentRecord,
  oldAccessKey: string | undefined,
  newSalt: string,
  newHash: string,
  newAccessKey: string,
  issuedPassword: string,
  classes: ClassRoom[],
): Promise<void> {
  const id = safeDocId(stu.id, 'stu');
  const stuPath = `teachers/${uid}/students/${id}`;
  const stuRef = doc(db, 'teachers', uid, 'students', id);

  try {
    const snap = await getDoc(stuRef);
    if (snap.exists()) {
      await updateDoc(stuRef, {
        passwordSalt: newSalt.slice(0, 64),
        passwordHash: newHash.slice(0, 128),
        accessKey: newAccessKey,
        issuedPassword: issuedPassword.slice(0, 64),
        updatedAt: serverTimestamp(),
      });
    } else {
      await syncStudentToCloud(
        uid,
        bundleId,
        {
          ...stu,
          passwordSalt: newSalt,
          passwordHash: newHash,
          accessKey: newAccessKey,
          issuedPassword,
        },
        classes,
      );
      return;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, stuPath);
  }

  // Revoke old access pass so old password stops working immediately
  if (oldAccessKey && oldAccessKey !== newAccessKey && ACCESS_KEY_RE.test(oldAccessKey)) {
    try {
      await deleteDoc(doc(db, 'studentAccess', oldAccessKey));
    } catch {
      // Old pass may not have existed in cloud; safe to ignore
    }
  }

  const cleanUser = normalizeUsername(stu.username) || 'hocvien';
  const cleanClassId = safeDocId(stu.classId, 'cls');
  const clsName = clampStr(
    classes.find((c) => c.id === stu.classId)?.name || stu.classId,
    120,
    'Lớp học',
  );
  await upsertStudentAccessPass(uid, bundleId, newAccessKey, {
    studentId: id,
    studentName: clampStr(stu.name, 120, 'Học viên'),
    username: cleanUser.slice(0, 64),
    classId: cleanClassId,
    className: clsName,
  });
}

/** Delete students and immediately revoke their StudentAccessPass documents in Firestore */
export async function syncDeleteStudentsFromCloud(
  uid: string,
  removedStudents: StudentRecord[],
): Promise<void> {
  await Promise.all(
    removedStudents.map(async (stu) => {
      const id = safeDocId(stu.id, 'stu');
      try {
        await deleteDoc(doc(db, 'teachers', uid, 'students', id));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `teachers/${uid}/students/${id}`);
      }
      if (stu.accessKey && ACCESS_KEY_RE.test(stu.accessKey)) {
        try {
          await deleteDoc(doc(db, 'studentAccess', stu.accessKey));
        } catch {
          // May already be absent
        }
      }
    }),
  );
}

/** Sync a vocab set to teacher subcollection */
export async function syncVocabSetToCloud(uid: string, set: VocabSet): Promise<void> {
  const id = safeDocId(set.id, 'vs');
  const path = `teachers/${uid}/vocabSets/${id}`;
  const ref = doc(db, 'teachers', uid, 'vocabSets', id);
  const fields = {
    title: clampStr(set.title, 120, 'Bộ từ vựng'),
    topic: clampStr(set.topic, 120, 'General'),
    partName: clampStr(set.partName, 64, 'Phần 1'),
    hue: Math.min(360, Math.max(0, Number(set.hue) || 210)),
    sortOrder: Math.min(1000, Math.max(0, Number(set.sortOrder) || 0)),
    words: stripUndefined(set.words.slice(0, 200)),
  };
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, { ...fields, updatedAt: serverTimestamp() });
    } else {
      await setDoc(ref, {
        ownerId: uid,
        ...fields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/** Delete a vocab set from teacher subcollection in Firestore */
export async function deleteVocabSetFromCloud(uid: string, setId: string): Promise<void> {
  const id = safeDocId(setId, 'vs');
  const path = `teachers/${uid}/vocabSets/${id}`;
  try {
    await deleteDoc(doc(db, 'teachers', uid, 'vocabSets', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/** Sync an assignment to teacher subcollection */
export async function syncAssignmentToCloud(uid: string, asg: Assignment): Promise<void> {
  const id = safeDocId(asg.id, 'asg');
  const path = `teachers/${uid}/assignments/${id}`;
  const ref = doc(db, 'teachers', uid, 'assignments', id);
  const fields = {
    classId: safeDocId(asg.classId, 'cls'),
    title: clampStr(asg.title, 160, 'Bài tập'),
    instructions: clampStr(asg.instructions, 1000),
    mode: asg.mode,
    durationMinutes: Math.min(300, Math.max(1, Number(asg.durationMinutes) || 15)),
    dueDateLabel: clampStr(asg.dueDateLabel, 64),
    questions: stripUndefined(asg.questions.slice(0, 100)),
  };
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, { ...fields, updatedAt: serverTimestamp() });
    } else {
      await setDoc(ref, {
        ownerId: uid,
        ...fields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/** Delete an assignment from teacher subcollection in Firestore */
export async function deleteAssignmentFromCloud(uid: string, assignmentId: string): Promise<void> {
  const id = safeDocId(assignmentId, 'asg');
  const path = `teachers/${uid}/assignments/${id}`;
  try {
    await deleteDoc(doc(db, 'teachers', uid, 'assignments', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/** Sync a full snapshot of missing local classes, students (with accessKey), vocabSets, assignments, and curriculum bundle */
export async function syncWorkspaceSnapshotToCloud(
  uid: string,
  bundleId: string,
  teacherName: string,
  state: AppState,
  known?: {
    existingClassIds?: Set<string>;
    existingStudentIds?: Set<string>;
    existingVocabIds?: Set<string>;
    existingAssignmentIds?: Set<string>;
  },
): Promise<void> {
  // Sync classes
  const classesToPush = known?.existingClassIds
    ? state.classes.filter((c) => !known.existingClassIds!.has(c.id))
    : state.classes;
  await Promise.all(classesToPush.slice(0, 50).map((cls) => syncClassToCloud(uid, cls)));

  // Sync students (always ensure any student with an accessKey has an active StudentAccessPass!)
  const studentsToPush = state.students.filter(
    (s) => Boolean(s.accessKey) || !known?.existingStudentIds?.has(s.id),
  );
  for (const stu of studentsToPush.slice(0, 200)) {
    await syncStudentToCloud(uid, bundleId, stu, state.classes);
  }

  // Sync vocab sets & assignments not yet in cloud
  const vocabToPush = known?.existingVocabIds
    ? state.vocabSets.filter((v) => !known.existingVocabIds!.has(v.id))
    : state.vocabSets;
  await Promise.all(vocabToPush.slice(0, 30).map((v) => syncVocabSetToCloud(uid, v)));

  const asgToPush = known?.existingAssignmentIds
    ? state.assignments.filter((a) => !known.existingAssignmentIds!.has(a.id))
    : state.assignments;
  await Promise.all(asgToPush.slice(0, 40).map((a) => syncAssignmentToCloud(uid, a)));

  // Publish curriculum bundle for students
  await publishClassroomBundle(uid, bundleId, teacherName, state);
}

/**
 * Cross-Device Student Login:
 * Computes the deterministic 64-hex SHA-256 accessKey from (username, password)
 * and fetches `/studentAccess/{accessKey}` + `/classroomBundles/{bundleId}`.
 * Works on ANY device, phone, tablet, or incognito browser with zero PII exposure.
 */
export async function authenticateStudentFromCloud(
  username: string,
  password: string,
): Promise<CloudStudentAuthResult | null> {
  const cleanUser = normalizeUsername(username);
  const cleanPass = String(password ?? '').trim();
  if (!cleanUser || !cleanPass) return null;

  const accessKey = await computeStudentAccessKey(cleanUser, cleanPass);
  if (!ACCESS_KEY_RE.test(accessKey)) return null;

  const passRef = doc(db, 'studentAccess', accessKey);
  let passSnap;
  try {
    passSnap = await Promise.race([
      getDoc(passRef),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 4000)),
    ]);
    if (!passSnap) return null;
  } catch (error) {
    // Offline or network failure — let caller fall back to local check
    console.warn('Cloud student lookup unavailable:', error);
    return null;
  }

  if (!passSnap.exists()) {
    return null;
  }

  const rawPass = passSnap.data() as StudentAccessPassData;
  if (!rawPass.active || rawPass.username.toLowerCase() !== cleanUser) {
    return null;
  }

  const bundle = rawPass.bundleId ? await fetchClassroomBundle(rawPass.bundleId) : null;

  return { pass: rawPass, bundle };
}

/**
 * Fetch the latest teacher curriculum bundle (classes, vocabSets, assignments, announcements)
 * so logged-in students can immediately receive newly published exams without logging out.
 */
export async function fetchClassroomBundle(
  bundleId: string,
): Promise<ClassroomBundleData | null> {
  if (!bundleId || !BUNDLE_ID_RE.test(bundleId)) return null;
  try {
    const bundleSnap = await Promise.race([
      getDoc(doc(db, 'classroomBundles', bundleId)),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 4000)),
    ]);
    if (!bundleSnap || !bundleSnap.exists()) return null;
    const b = bundleSnap.data() as ClassroomBundleData;
    return {
      ownerId: b.ownerId,
      teacherName: b.teacherName,
      classes: Array.isArray(b.classes) ? b.classes : [],
      vocabSets: Array.isArray(b.vocabSets) ? b.vocabSets : [],
      assignments: Array.isArray(b.assignments) ? b.assignments : [],
      announcements: Array.isArray(b.announcements) ? b.announcements : [],
      questionTopics: Array.isArray(b.questionTopics) ? b.questionTopics : [],
    };
  } catch (error) {
    console.warn('Could not load classroom bundle:', error);
    return null;
  }
}
