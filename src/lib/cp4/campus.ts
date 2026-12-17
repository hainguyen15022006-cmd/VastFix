// Optional verified campus geofence. No invented GPS boundary is shipped.
export function insideCampus(latitude:number,longitude:number){
  const raw=process.env.VASTFIX_CAMPUS_BOUNDS;if(!raw)return true;
  const parts=raw.split(",");if(parts.length!==4||parts.some(p=>!p.trim()))throw new Error("VASTFIX_CAMPUS_BOUNDS must be south,west,north,east");
  const [south,west,north,east]=parts.map(Number);
  if(![south,west,north,east].every(Number.isFinite)||south < -90||north>90||west < -180||east>180||south>=north||west>=east)throw new Error("Invalid VASTFIX_CAMPUS_BOUNDS");
  return latitude>=south&&latitude<=north&&longitude>=west&&longitude<=east;
}
