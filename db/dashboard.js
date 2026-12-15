import prisma from './prisma';

// Queries for the institution overview page (pages/institutions/[institutionId].js).
// They select only the few fields the page aggregates. Loading full rows with all
// their relations made the page run out of time/memory on large institutions
// (~50k evaluations), which showed up as a 500 error.

export const getEvaluationsForDashboard = async (institutionId) => {
  const evaluations = await prisma.evaluations.findMany({
    where: {
      institutionId,
      Objectives: { deletedAt: null },
      Students: { deactivatedAt: null, deletedAt: null },
    },
    select: {
      studentId: true,
      objectiveId: true,
      Classes: { select: { name: true } },
      Objectives: { select: { Cores: { select: { name: true } } } },
      LevelsOfAchievement_Evaluations_levelOfAchievementIdToLevelsOfAchievement: {
        select: { name: true, value: true },
      },
    },
    take: 100000,
  });

  return evaluations.map((evaluation) => ({
    studentId: evaluation.studentId,
    objectiveId: evaluation.objectiveId,
    classroom: evaluation.Classes,
    core: evaluation.Objectives?.Cores,
    levelOfAchievement: evaluation.LevelsOfAchievement_Evaluations_levelOfAchievementIdToLevelsOfAchievement,
  }));
};

export const getObservationsForDashboard = async (institutionId) => {
  const observations = await prisma.observations.findMany({
    where: { institutionId, deletedAt: null },
    select: {
      Classes: { select: { name: true } },
      Cores: { select: { name: true } },
    },
    take: 10000,
  });

  return observations.map((observation) => ({
    classroom: observation.Classes,
    core: observation.Cores,
  }));
};

// For each classroom, how many evaluations are possible per core:
// (objectives of the core assigned to the classroom) x (active students in the classroom).
// Same numbers as getAllCoresWithAdvancement(...).possibleEvaluations, without loading
// every evaluation of every classroom. Returns { [classroomId]: [{ name, possibleEvaluations }] }
// with one entry per core of the institution.
export const getPossibleEvaluationsForDashboard = async (institutionId, classroomIds) => {
  if (classroomIds.length === 0) return {};

  const [cores, studentCounts, objectives] = await Promise.all([
    prisma.cores.findMany({
      where: { institutionId },
      select: { id: true, name: true },
    }),
    prisma.students.groupBy({
      by: ['classId'],
      where: { classId: { in: classroomIds }, deactivatedAt: null, deletedAt: null },
      _count: { _all: true },
    }),
    prisma.objectives.findMany({
      where: {
        deletedAt: null,
        Cores: { institutionId },
        Classes: { some: { id: { in: classroomIds } } },
      },
      select: {
        coreId: true,
        Classes: { where: { id: { in: classroomIds } }, select: { id: true } },
      },
    }),
  ]);

  const studentsByClassroom = {};
  studentCounts.forEach(({ classId, _count }) => {
    studentsByClassroom[classId] = _count._all;
  });

  const objectivesByClassroomAndCore = {};
  objectives.forEach(({ coreId, Classes }) => {
    Classes.forEach(({ id: classroomId }) => {
      const key = `${classroomId},${coreId}`;
      objectivesByClassroomAndCore[key] = (objectivesByClassroomAndCore[key] || 0) + 1;
    });
  });

  const result = {};
  classroomIds.forEach((classroomId) => {
    const students = studentsByClassroom[classroomId] || 0;
    result[classroomId] = cores.map((core) => ({
      name: core.name,
      possibleEvaluations: (objectivesByClassroomAndCore[`${classroomId},${core.id}`] || 0) * students,
    }));
  });

  return result;
};
