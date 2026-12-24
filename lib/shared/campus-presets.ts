/**
 * 广东第二师范学院两校区常用地点预设。
 *
 * 坐标均来自高德地图 Web 服务（GCJ02，经度在前、纬度在后），按“校区 + 常用地点”
 * 人工筛选；只收录能在地图上检索到的实点，不使用估算坐标。选点确认后会与地图点选
 * 一样转换为 WGS84 再写入任务。
 */
export type CampusId = "huadu" | "haizhu";

export interface CampusPreset {
  id: string;
  /** 选点面板里的短标签。 */
  label: string;
  /** 回填到任务表单的完整地点名，带校区前缀避免歧义。 */
  name: string;
  address: string;
  /** 高德 GCJ02。 */
  lng: number;
  lat: number;
}

export interface CampusPresetGroup {
  id: CampusId;
  label: string;
  address: string;
  places: readonly CampusPreset[];
}

export const CAMPUS_PRESET_GROUPS: readonly CampusPresetGroup[] = [
  {
    id: "huadu",
    label: "花都校区",
    address: "广州市花都区迎宾大道西30号",
    places: [
      {
        id: "huadu-library",
        label: "图书馆",
        name: "花都校区图书馆",
        address: "迎宾大道西30号广东第二师范学院(花都校区)",
        lng: 113.185074,
        lat: 23.405341,
      },
      {
        id: "huadu-teaching-a",
        label: "教学楼 A 栋",
        name: "花都校区教学楼 A 栋",
        address: "迎宾大道西30号广东第二师范学院(花都校区)",
        lng: 113.184575,
        lat: 23.407475,
      },
      {
        id: "huadu-art-building",
        label: "艺术楼",
        name: "花都校区艺术楼（音乐学院）",
        address: "迎宾大道33号广东第二师范学院花都校区艺术楼",
        lng: 113.184325,
        lat: 23.402475,
      },
      {
        id: "huadu-first-canteen",
        label: "第一食堂",
        name: "花都校区第一食堂",
        address: "迎宾大道西30号广东第二师范学院(花都校区)",
        lng: 113.184875,
        lat: 23.406425,
      },
      {
        id: "huadu-gym",
        label: "体育馆",
        name: "花都校区体育馆",
        address: "荔红北路与茶岭路交叉口东440米",
        lng: 113.185425,
        lat: 23.402975,
      },
      {
        id: "huadu-field",
        label: "操场",
        name: "花都校区操场",
        address: "迎宾大道西30号广东第二师范学院(花都校区)",
        lng: 113.186893,
        lat: 23.404187,
      },
      {
        id: "huadu-basketball-court",
        label: "篮球场",
        name: "花都校区篮球场",
        address: "迎宾大道西30号广东第二师范学院(花都校区)",
        lng: 113.186478,
        lat: 23.405303,
      },
      {
        id: "huadu-dormitory",
        label: "学生宿舍楼",
        name: "花都校区学生宿舍楼",
        address: "米岗南街与米岗东街交叉口西20米",
        lng: 113.185425,
        lat: 23.408225,
      },
      {
        id: "huadu-faculty-apartment",
        label: "教师公寓",
        name: "花都校区教师公寓",
        address: "秀全街道迎宾大道西30号广东第二师范学院(花都校区)",
        lng: 113.184827,
        lat: 23.407464,
      },
      {
        id: "huadu-express",
        label: "快递站",
        name: "花都校区圆通快递站",
        address: "迎宾大道西30号",
        lng: 113.186225,
        lat: 23.406525,
      },
    ],
  },
  {
    id: "haizhu",
    label: "海珠校区",
    address: "广州市海珠区新港中路351号",
    places: [
      {
        id: "haizhu-library",
        label: "图书馆",
        name: "海珠校区图书馆",
        address: "新港中路351号",
        lng: 113.317155,
        lat: 23.099117,
      },
      {
        id: "haizhu-first-canteen",
        label: "第一食堂",
        name: "海珠校区第一食堂",
        address: "新港中路351号广东第二师范学院内",
        lng: 113.316093,
        lat: 23.097545,
      },
      {
        id: "haizhu-sports-ground",
        label: "运动场",
        name: "海珠校区运动场",
        address: "新港中路351号广东第二师范学院(海珠校区)",
        lng: 113.31795,
        lat: 23.099268,
      },
      {
        id: "haizhu-natatorium",
        label: "游泳馆",
        name: "海珠校区游泳馆",
        address: "新港中路351号广东第二师范学院内",
        lng: 113.318162,
        lat: 23.100719,
      },
      {
        id: "haizhu-dormitory",
        label: "学生宿舍",
        name: "海珠校区学生宿舍",
        address: "新港中路351号",
        lng: 113.31646,
        lat: 23.098607,
      },
      {
        id: "haizhu-dormitory-8",
        label: "宿舍 8 栋",
        name: "海珠校区学生宿舍 8 栋",
        address: "新港中路351号广东第二师范学院海珠校区学生宿舍",
        lng: 113.315725,
        lat: 23.098025,
      },
      {
        id: "haizhu-sport-college",
        label: "体育学院",
        name: "海珠校区体育学院",
        address: "新港中路351号",
        lng: 113.317971,
        lat: 23.100194,
      },
      {
        id: "haizhu-physics",
        label: "物理系",
        name: "海珠校区物理系",
        address: "新港中路351号",
        lng: 113.316955,
        lat: 23.099548,
      },
      {
        id: "haizhu-print-center",
        label: "印务中心",
        name: "海珠校区印务中心",
        address: "广州大道南广东第二师范学院(海珠校区)",
        lng: 113.316795,
        lat: 23.099677,
      },
      {
        id: "haizhu-west-takeout",
        label: "西门外卖柜",
        name: "海珠校区西门外卖柜",
        address: "广州大道南与南贤大街交叉口南200米",
        lng: 113.315625,
        lat: 23.097928,
      },
    ],
  },
];
