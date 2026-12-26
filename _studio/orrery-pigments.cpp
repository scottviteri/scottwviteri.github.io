// Deterministic, seamless equirectangular texture painter for A Single Sun.
// g++ -std=c++17 -O3 -fopenmp ../_studio/orrery-pigments.cpp -lwebp -o pigments
// Run ./pigments in orrery. Imagemaking has no external input.
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdio>
#include <cstdint>
#include <vector>
#include <webp/encode.h>

using namespace std;
constexpr float PI=3.141592654f;
struct V {float x,y,z;
  V operator+(V b)const{return {x+b.x,y+b.y,z+b.z};}
  V operator-(V b)const{return {x-b.x,y-b.y,z-b.z};}
  V operator*(float k)const{return {x*k,y*k,z*k};}
};
float dot(V a,V b){return a.x*b.x+a.y*b.y+a.z*b.z;}
float sat(float x){return max(0.f,min(1.f,x));}
float mix(float a,float b,float t){return a+(b-a)*t;}
unsigned hash_(unsigned x){x^=x>>16;x*=0x7feb352du;x^=x>>15;x*=0x846ca68bu;x^=x>>16;return x;}
float uni(unsigned i){return float(hash_(i)>>8)/16777216.f;}
float cub(float x){return x*x*(3.f-2.f*x);}
constexpr int M=64;
float L[M][M][M];
float noise(V p){
  int x=floorf(p.x),y=floorf(p.y),z=floorf(p.z);
  float a=cub(p.x-x),b=cub(p.y-y),c=cub(p.z-z);
  int x0=x&(M-1),x1=(x+1)&(M-1),y0=y&(M-1),y1=(y+1)&(M-1),z0=z&(M-1),z1=(z+1)&(M-1);
  return mix(mix(mix(L[z0][y0][x0],L[z0][y0][x1],a),mix(L[z0][y1][x0],L[z0][y1][x1],a),b),
             mix(mix(L[z1][y0][x0],L[z1][y0][x1],a),mix(L[z1][y1][x0],L[z1][y1][x1],a),b),c);
}
V twist(V p){return V{.8f*p.x-.6f*p.z,-.36f*p.x+.8f*p.y-.48f*p.z,.48f*p.x+.6f*p.y+.64f*p.z}*2.05f+V{23,16,11};}
float fBm(V p,int n=6,float h=.55f){float a=1,r=0;for(int i=0;i<n;++i){r+=a*noise(p);p=twist(p);a*=h;}return r;}
V curl(V p,int n=4){return {fBm(p,n),fBm(p+V{21,31,15},n),fBm(p+V{13,32,44},n)};}
float sq(float x){return x*x;}
V nebula(V d){
  V p=d*2.25f+V{.1f,2.25f,13.13f};
  V warp=curl(p*1.4f);
  V v=p+warp*.31f;
  V q=v+curl(v*2.58f)*.10f;
  float t=d.y-.37f*d.x+.10f*d.z+.12f*warp.x;
  float sheet=expf(-sq(t*2.45f)), rift=expf(-sq((t+.025f)*6.f));
  float low=fBm(v*1.6f,7,.64f), med=fBm(q*4.25f,7,.62f), cirrus=fBm(v*15.f,5,.59f);
  float edge=powf(sat(1.f-fabsf(med-.08f)*1.6f),3.f);
  float smoke=sat(.51f+.31f*med-.25f*low+.16f*cirrus);
  float ribbon=powf(sat(.36f+.42f*low+.1f*cirrus),2.f);
  float dust=sat(.32f+.41f*med+.19f*cirrus);
  V dark=V{4.5f,7,14}+V{4,5,11}*sat(.28f+.26f*low);
  V fog=V{14,23,39}*smoke+V{2.5f,3,6}*(.55f+.40f*cirrus);
  V icy=V{30,73,105}*(.25f+smoke)*(.22f+.78f*dust)
       +V{55,95,107}*(.68f*edge+.6f*ribbon)*smoke;
  V hot=V{85,42,31}*(.38f+smoke)*(1.f-.9f*dust)+V{173,121,81}*(.72f*edge+.5f*ribbon)*smoke;
  float tint=cub(sat(.14f-d.x*.30f-.15f*d.z+.43f*low+.12f*cirrus-.21f*med));
  V bright=icy*(1-tint)+hot*tint;
  float gleam=powf(smoke,1.4f)*.92f+.2f*edge;
  float cut=sat(1.f-.58f*rift*sat(.75f+.51f*low-.26f*med));
  V sky=dark+fog*(.36f+.48f*sheet)+bright*(sheet*(.43f+.68f*rift)*(.28f+gleam)*cut);
  sky=sky+V{3,6,9}*(sheet*.6f*fBm(q*24.f,5,.57f));
  return sky;
}
V photosphere(V d){
  V p=d*3.1f+V{3.3f,4,5.2f};
  V q=p+curl(p*.85f,5)*.38f;
  V v=q+curl(q*2.55f,5)*.115f;
  float a=fBm(q*1.4f,7,.57f),b=fBm(v*3.2f,7,.57f);
  float fine=fBm(v*9.5f,5,.57f);
  float cells=powf(sat(1.f-fabsf(a+.1f*b)*1.5f),4.f);
  float tone=sat(.47f+.22f*a+.19f*b+.13f*fine+.26f*cells);
  return V{255,255,255}*tone;
}
void paint(bool sky,int w,int h,const char* path){
  vector<V> pixels(w*h);
  #pragma omp parallel for schedule(dynamic) num_threads(4)
  for(int j=0;j<h;j++)for(int i=0;i<w;i++){
    float x=(2.f*(i+.5f)/w-1.f)*PI,y=(.5f-(j+.5f)/h)*PI;
    V d{cosf(y)*sinf(x),sinf(y),cosf(y)*cosf(x)};
    V col=sky?nebula(d):photosphere(d);
    float grain=(uni(i+j*w+1)+uni(i+j*w+17)-1.f)*(sky?4.5f:11.f);
    pixels[i+j*w]=col+V{grain,grain,grain};
  }
  if(sky){
    // Tiny illuminated dust motes. Density uniform per solid angle.
    for(int i=1;i<=55000;i++){
      unsigned n=i*11;
      float px=w*uni(n), phi=asinf(2.f*uni(n+1)-1),py=h*(.5f+phi/PI);
      float ct=max(.042f,cosf(phi)), size=powf(uni(n+2),9.f);
      float mag=(.12f+.4f*uni(n+3)+1.15f*size)*(.5f+.65f*uni(n+4));
      float r=.34f+.62f*size,halo=.59f+size*2.55f;
      float hue=uni(n+5);
      V col=hue<.38f?V{255,210,167}:hue>.71f?V{152,200,255}:V{233,243,255};
      int m=ceilf(3.7f*halo),mx=ceilf(3.7f*halo/ct);
      for(int j=max(0,int(py)-m);j<=min(h-1,int(py)+m);j++)for(int k=int(px)-mx;k<=int(px)+mx;k++){
        float x=(k-px)*ct,y=j-py,r2=x*x+y*y;
        float v=mag*(expf(-.5f*r2/sq(r))+.155f*expf(-.45f*r2/sq(halo)));
        if(size>.9f)v+=mag*.24f*expf(-sqrtf(min(x*x,y*y))/.48f-sqrtf(r2)/(halo*1.45f));
        int p=(k+w)%w+j*w;
        pixels[p]=pixels[p]+col*v;
      }
    }
  }
  vector<uint8_t> rgb(w*h*3);
  auto byte=[](float x){return uint8_t(sat((x+.5f)/255.f)*255.f);};
  for(int i=0;i<w*h;i++){rgb[i*3]=byte(pixels[i].x);rgb[i*3+1]=byte(pixels[i].y);rgb[i*3+2]=byte(pixels[i].z);}
  uint8_t* webp;
  size_t n=WebPEncodeRGB(rgb.data(),w,h,w*3,sky?92.f:94.f,&webp);
  FILE* f=fopen(path,"wb");if(!f||!n){perror(path);exit(1);}
  fwrite(webp,1,n,f);fclose(f);WebPFree(webp);printf("%s %zu\n",path,n);
}
int main(){
  for(int i=0;i<M*M*M;i++)L[i/(M*M)][i/M%M][i%M]=2.f*uni(i+19503)-1.f;
  paint(true,4096,2048,"firmament.webp");
  paint(false,1024,512,"plasma.webp");
}
