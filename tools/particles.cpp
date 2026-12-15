// CIC interpolation for the periodic particle-mesh illustration in web.py.
#include <cmath>
#include <cstddef>

template<bool interpolate>
void cic(float *points, float *grid, float *out, int count, int n) {
  for (int i=0;i<count;i++) {
    int cell[3], other[3];
    float weight[3];
    for (int j=0;j<3;j++) {
      float v = points[3*i+j];
      v -= n*std::floor(v/n);
      int a = int(v);
      cell[j]=a % n;
      other[j]=(a+1)%n;
      weight[j]=v-a;
    }
    float sum=0;
    for (int a=0;a<2;a++) {
      int x = a ? other[0] : cell[0];
      float u = a ? weight[0] : 1-weight[0];
      for (int b=0;b<2;b++) {
        int y = b ? other[1] : cell[1];
        float v = b ? weight[1] : 1-weight[1];
        int off=(x*n+y)*n;
        float w=u*v;
        if constexpr(interpolate) {
          sum += w * (grid[off+cell[2]]*(1-weight[2]) + grid[off+other[2]]*weight[2]);
        } else {
          grid[off+cell[2]]+=w*(1-weight[2]);
          grid[off+other[2]]+=w*weight[2];
        }
      }
    }
    if constexpr(interpolate) out[3*i]=sum;
  }
}

extern "C" void deposit(float *points, float *grid, int count, int n){
  cic<false>(points,grid,nullptr,count,n);
}
extern "C" void sample(float *points, float *grid, float *out, int count, int n){
  cic<true>(points,grid,out,count,n);
}
