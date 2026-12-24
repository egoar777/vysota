// Feed decompressed occupancy.bin on stdin. Output a 128x128x16 RGBA8
// volume: sky visibility, signed horizontal sky moment and bounced sunlight.
#include <cmath>
#include <cstdio>
#include <algorithm>
#include <thread>
#include <vector>
using namespace std;
static unsigned char solid[64][512][512], light[16][128][128][4];
static float trace(float x,float y,float z,float dx,float dy,float dz){
 for(int i=0;i<640;i++){
  x+=dx; y+=dy; z+=dz;
  if(y>=59 || y<1)return 0;
  if(x<12||x>=496||z<30||z>470)return 1;
  if(solid[int(y)][int(z)][int(x)])return 0;
 }
 return 1;
}
void bake(int j){
 for(int k=0;k<128;k++)for(int i=0;i<128;i++){
  float x=i*4+2,y=j*4+2,z=k*4+2;
  float sky=0,mx=0,mz=0,bounce=0;
  for(int s=0;s<96;s++){
   float h=(s+.5f)/96, r=sqrtf(1-h*h);
   float a=s*2.399963f, dx=r*cosf(a),dz=r*sinf(a);
   float v=trace(x,y,z,dx,h,dz);
   sky+=v;mx+=v*dx;mz+=v*dz;
   if(s%3==0){
    float u=x,w=z,t=y;
    for(int n=0;n<100;n++){
     u+=dx;w+=dz;t-=h;
     if(u<0||u>=512||w<0||w>=512||t<1)break;
     if(solid[int(t)][int(w)][int(u)]){
      bounce+=.56f*trace(u-2*dx,t+2*h,w-2*dz,.81,.40,.545)
             +.44f*trace(u-2*dx,t+2*h,w-2*dz,-.85,.358,-.383);
      break;
     }
    }
   }
  }
  auto &p=light[j][k][i];
  p[0]=roundf(255*sky/96);p[1]=128+mx*4;p[2]=128+mz*4;p[3]=roundf(255*bounce/32);
 }
}
int main(){
 if(fread(solid,1,sizeof solid,stdin)!=sizeof solid)return 1;
 vector<thread> jobs;
 for(int y=0;y<16;y++)jobs.emplace_back(bake,y);
 for(auto &job:jobs)job.join();
 fwrite(light,1,sizeof light,stdout);
}
