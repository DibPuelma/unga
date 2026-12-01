import prisma from './prisma';
import { parseObservationAssets } from './observation';
import { withParsedAssets } from './user';
import { getStoredTextsByTimePeriod, sanitizeTextsByTimePeriod } from 'src/helpers/reportTexts';

export const getOrCreateStudentLastReport = async (student, classroom, userId) => {
  let report = await prisma.reports.findUnique({
    where: {
      studentId_classroomId: {
        studentId: student,
        classroomId: classroom,
      },
    },
    include: {
      Students: true,
      Classes: {
        include: {
          Levels: true,
          users: true,
        },
      },
      Institutions: true,
      users_Reports_teacherIdTousers: true,
      Observations: {
        include: {
          users: true,
        },
      },
    },
  });

  if (!report) {
    const classroomRecord = await prisma.classes.findUnique({
      where: { id: classroom },
      include: {
        Institutions: true,
        users: true,
      },
    });

    const reportInclude = {
      Students: true,
      Classes: {
        include: {
          Levels: true,
          users: true,
        },
      },
      Institutions: true,
      users_Reports_teacherIdTousers: true,
      Observations: {
        include: {
          users: true,
        },
      },
    };

    try {
      report = await prisma.reports.create({
        data: {
          studentId: student,
          classroomId: classroom,
          institutionId: classroomRecord.institutionId,
          teacherId: classroomRecord.mainTeacherId || userId,
          users_UpdatedBy: {
            connect: { id: userId },
          },
        },
        include: reportInclude,
      });
    } catch (e) {
      if (e.code === 'P2002') {
        report = await prisma.reports.findUnique({
          where: { studentId_classroomId: { studentId: student, classroomId: classroom } },
          include: reportInclude,
        });
      } else {
        throw e;
      }
    }
  }

  // Swap the stored observation ids for the full observations, per time period.
  const storedTextsByTimePeriod = getStoredTextsByTimePeriod(report);
  const allObservationIds = [...new Set(
    Object.values(storedTextsByTimePeriod).flatMap((texts) => (
      Object.values(texts?.observationsByCore || {}).flat()
    ))
  )];
  const observations = allObservationIds.length > 0
    ? await prisma.observations.findMany({
      where: { id: { in: allObservationIds } },
      include: { users: true },
    })
    : [];
  const observationsById = Object.fromEntries(observations.map((obs) => [
    obs.id,
    { ...obs, teacher: obs.users, assets: parseObservationAssets(obs.assets) },
  ]));
  const textsByTimePeriod = Object.fromEntries(
    Object.entries(storedTextsByTimePeriod).map(([timePeriod, texts]) => [
      timePeriod,
      {
        ...(typeof texts?.showInPdf === 'boolean' ? { showInPdf: texts.showInPdf } : {}),
        summary: texts?.summary || '',
        descriptionByScope: texts?.descriptionByScope || {},
        observationsByCore: Object.fromEntries(
          Object.entries(texts?.observationsByCore || {}).map(([coreId, ids]) => [
            coreId,
            (ids || []).map((id) => observationsById[id]).filter(Boolean),
          ])
        ),
      },
    ])
  );

  return JSON.parse(JSON.stringify({
    ...report,
    classroom: {
      ...report.Classes,
      level: report.Classes.Levels,
      mainTeacher: withParsedAssets(report.Classes.users),
    },
    institution: report.Institutions,
    student: report.Students,
    textsByTimePeriod,
  }));
}

export const updateReport = async (data) => {
  const {
    id,
    textsByTimePeriod,
    summary,
    descriptionByScope,
    generalCommentPosition,
    observationsByCore,
    teacher,
    download,
  } = data;

  const updateData = {};
  if (textsByTimePeriod !== undefined) {
    updateData.textsByTimePeriod = sanitizeTextsByTimePeriod(textsByTimePeriod);
  }
  // Legacy single-period fields: only an editor opened before per-period texts shipped
  // still sends them. Never blank them when they are missing — they are the backup of
  // the texts written before the split.
  if (summary !== undefined) updateData.summary = summary;
  if (descriptionByScope !== undefined) updateData.descriptionByScope = descriptionByScope || {};
  if (generalCommentPosition !== undefined) updateData.generalCommentPosition = generalCommentPosition;
  if (observationsByCore !== undefined) updateData.observationsByCore = observationsByCore || {};

  if (!download) {
    updateData.updatedAt = new Date();
  }

  // Handle updatedBy array
  const report = await prisma.reports.findUnique({
    where: { id },
    include: {
      users_UpdatedBy: true,
    },
  });

  const updatedByIds = [...new Set([...(report?.users_UpdatedBy?.map((u) => u.id) || []), teacher])];

  const updatedReport = await prisma.reports.update({
    where: { id },
    data: {
      ...updateData,
      users_UpdatedBy: {
        set: updatedByIds.map((id) => ({ id })),
      },
    },
    include: {
      Students: true,
      Classes: {
        include: {
          Levels: true,
          users: true,
        },
      },
      Institutions: true,
      users_Reports_teacherIdTousers: true,
    },
  });

  return updatedReport;
}
