import { prisma } from "../src/db";

async function main(){
  await prisma.$transaction(async tx=>{
    for(const code of ["A21","2H"]){
      const marker={code,nameVi:`Tòa ${code} (minh họa)`,nameEn:`${code} (demo)`};
      const existing=await tx.building.findUnique({where:{code}});
      // An existing verified/custom catalog is never supplemented with made-up rooms.
      if(existing&&(!existing.active||existing.nameVi!==marker.nameVi||existing.nameEn!==marker.nameEn))continue;
      const building=existing??await tx.building.create({data:marker});
      // Hải Anh supplied eight floors; numbering and generic demo areas are
      // placeholders, not a verified room inventory. Coordinates stay null.
      for(let i=1;i<=8;i++){
        const marker={buildingId:building.id,code:String(i),nameVi:`Tầng ${i} (minh họa)`,nameEn:`Floor ${i} (demo)`,sortOrder:i};
        const existing=await tx.floor.findUnique({where:{buildingId_code:{buildingId:building.id,code:String(i)}}});
        if(existing&&(!existing.active||existing.nameVi!==marker.nameVi||existing.nameEn!==marker.nameEn))continue;
        const floor=existing??await tx.floor.create({data:marker});
        for(const a of [{code:"HALL",nameVi:"Hành lang (minh họa)",nameEn:"Hallway (demo)"},{code:"OTHER",nameVi:"Khác (minh họa)",nameEn:"Other (demo)"}]){
          await tx.area.upsert({where:{floorId_code:{floorId:floor.id,code:a.code}},update:{},create:{floorId:floor.id,...a}});
        }
      }
    }
    await tx.slaPolicy.upsert({where:{revision:1},update:{},create:{revision:1,provisional:true,reason:"Lịch minh họa CP4, chưa phải lịch viện đã xác nhận",calendar:{workingDays:[1,2,3,4,5],intervals:[{start:"08:00",end:"12:00"},{start:"13:00",end:"17:00"}],holidays:[],exceptions:[]}}});
  });
  console.log("Seed CP4 minh họa: A21/2H, tầng/khu vực mẫu, chính sách SLA provisional. Không tạo tọa độ hoặc sự cố thật.");
}
main().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>prisma.$disconnect());
