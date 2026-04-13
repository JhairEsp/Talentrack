import { createClient } from '@/lib/supabase/server'
import { NextRequest, NextResponse } from 'next/server'

export async function GET(request: NextRequest) {
  const supabase = await createClient()

  const { data: { user } } = await supabase.auth.getUser()
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    // Get enrollments
    const { data: enrollments } = await supabase
      .from('enrollments')
      .select('id, classroom_id')
      .eq('student_id', user.id)

    if (!enrollments || enrollments.length === 0) {
      return NextResponse.json([])
    }

    // Get all classroom data for enrolled classrooms
    const classroomIds = enrollments.map(e => e.classroom_id)
    
    // Try without RLS restrictions - use .select('*') 
    const { data: classrooms, error: classError } = await supabase
      .from('classrooms')
      .select('id, name, subject, teacher_id')
      .in('id', classroomIds)



    const classroomMap = new Map(classrooms?.map(c => [c.id, c]) || [])

    // Get grades for each enrollment
    const courseGradesPromises = enrollments.map(async (enrollment: any) => {
      const { data: gradesData } = await supabase
        .from('grades')
        .select('exam_number, score')
        .eq('enrollment_id', enrollment.id)
        .order('exam_number', { ascending: true })

      const classroom = classroomMap.get(enrollment.classroom_id)
      const subject = classroom?.subject || 'Desconocido'
      const classroomName = classroom?.name || 'Desconocido'

      const gradesArray = gradesData || []
      const scores = gradesArray
        .map(g => g.score)
        .filter((s): s is number => s !== null)
      
      const average = scores.length > 0
        ? parseFloat((scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(2))
        : null

      return {
        classroom_name: `${subject} - ${classroomName}`,
        classroom_id: enrollment.classroom_id,
        subject,
        grades: Array.from({ length: 7 }, (_, i) => ({
          exam_number: i + 1,
          score: gradesArray.find(g => g.exam_number === i + 1)?.score || null,
        })),
        average,
      }
    })

    const courseGrades = await Promise.all(courseGradesPromises)
    return NextResponse.json(courseGrades)
  } catch (error) {
    console.error('Error fetching grades:', error)
    return NextResponse.json({ error: 'Internal error' }, { status: 500 })
  }
}
