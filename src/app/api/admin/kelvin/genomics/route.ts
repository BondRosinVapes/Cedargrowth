import { NextResponse } from 'next/server';
import { GENOMICS_COLUMNS } from '@/lib/admin/genomics';
import { kelvinGenomicsBody } from '@/lib/admin/kelvinGenomics';
import { getSupabaseServerClient } from '@/lib/supabase';
import { currentAdmin } from '@/lib/kelvinSession';

// Counts by kit status only. The select is the status column and nothing else,
// and the JSON is rebuilt from those counts. No kit, subject, consent, lab,
// date, delivery, or result leaves this route, including for the owner.

export const runtime = 'nodejs';

export async function GET() {
  const admin = await currentAdmin();
  if (!admin) return NextResponse.json({ error: 'No session' }, { status: 401 });

  const supabase = getSupabaseServerClient();
  if (!supabase) return NextResponse.json({ error: 'Not configured' }, { status: 503 });

  const { data, error } = await supabase.from('kelvin_kits').select(GENOMICS_COLUMNS).limit(100000);
  if (error || !Array.isArray(data)) {
    return NextResponse.json({ error: 'Genomics status could not be read.' }, { status: 503 });
  }

  return NextResponse.json(kelvinGenomicsBody(data));
}
