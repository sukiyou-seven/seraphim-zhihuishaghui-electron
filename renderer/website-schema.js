/* 官网动态表单离线兜底 schema。
 * 服务端 /api/org/website/schema 不可用时使用；引擎更新字段后重新生成。
 * 来源：webPublishEngine/admin.js CONTENT_SCHEMA。
 */
window.WEBSITE_SCHEMA = {
  "schemaVersion": 1,
  "source": "webPublishEngine/admin.js CONTENT_SCHEMA",
  "sections": [
    {
      "id": "brand",
      "label": "品牌与备案",
      "groups": [
        {
          "title": "品牌信息",
          "fields": [
            {
              "path": "brand.name",
              "label": "公司全称",
              "required": true,
              "maxlength": 100
            },
            {
              "path": "brand.shortName",
              "label": "公司简称",
              "required": true,
              "maxlength": 30
            },
            {
              "path": "brand.englishName",
              "label": "英文名称",
              "maxlength": 40
            },
            {
              "path": "brand.mark",
              "label": "LOGO 文字",
              "maxlength": 4,
              "help": "未设置 LOGO 图片时显示，建议 2 个字符"
            },
            {
              "path": "brand.logo",
              "label": "LOGO 图片",
              "type": "image",
              "full": true,
              "help": "支持 PNG/JPG/WebP/GIF，最大 5MB；建议透明背景、高度 80-120px；上传后点击保存生效"
            },
            {
              "path": "brand.tagline",
              "label": "品牌标语",
              "maxlength": 60
            },
            {
              "path": "brand.founded",
              "label": "成立年份",
              "maxlength": 10
            },
            {
              "path": "brand.description",
              "label": "公司简介",
              "type": "textarea",
              "rows": 3,
              "full": true,
              "help": "用于页脚与搜索引擎描述"
            }
          ]
        },
        {
          "title": "备案信息",
          "fields": [
            {
              "path": "icp.number",
              "label": "ICP 备案号",
              "placeholder": "例如：陕ICP备2026010115号-1"
            },
            {
              "path": "icp.url",
              "label": "备案查询链接",
              "placeholder": "https://beian.miit.gov.cn/"
            },
            {
              "path": "icp.police",
              "label": "公安备案号（可选）",
              "full": true
            }
          ]
        },
        {
          "title": "搜索引擎",
          "fields": [
            {
              "path": "seo.keywords",
              "label": "关键词",
              "full": true,
              "help": "多个关键词用英文逗号分隔。站点域名由平台统一管理，无需在此填写。"
            }
          ]
        }
      ]
    },
    {
      "id": "contact",
      "label": "联系方式",
      "groups": [
        {
          "title": "主要联系方式",
          "fields": [
            {
              "path": "contact.phone",
              "label": "联系电话",
              "maxlength": 30
            },
            {
              "path": "contact.email",
              "label": "邮箱",
              "maxlength": 120
            },
            {
              "path": "contact.address",
              "label": "地址",
              "maxlength": 120
            },
            {
              "path": "contact.workHours",
              "label": "工作时间",
              "maxlength": 60
            },
            {
              "path": "contact.wechat",
              "label": "微信说明",
              "maxlength": 60
            },
            {
              "path": "contact.wechatQr",
              "label": "微信二维码图片地址",
              "help": "可填写图片 URL 或 data:image/... 开头的图片"
            },
            {
              "path": "contact.formEnabled",
              "label": "启用联系表单",
              "type": "checkbox",
              "full": true,
              "help": "关闭后联系页不显示在线表单，只保留电话/邮箱等联系方式，适合暂不处理表单的站点"
            }
          ]
        },
        {
          "title": "办公地点",
          "fields": [
            {
              "path": "contact.locations",
              "type": "list",
              "itemTitle": "city",
              "addLabel": "添加办公地点",
              "fields": [
                {
                  "path": "city",
                  "label": "城市 / 分部"
                },
                {
                  "path": "address",
                  "label": "地址"
                },
                {
                  "path": "phone",
                  "label": "电话"
                }
              ]
            }
          ]
        }
      ]
    },
    {
      "id": "home",
      "label": "首页",
      "groups": [
        {
          "title": "首屏主视觉",
          "fields": [
            {
              "path": "hero.eyebrow",
              "label": "顶部小标签"
            },
            {
              "path": "hero.title",
              "label": "主标题"
            },
            {
              "path": "hero.titleAccent",
              "label": "副标题（渐变文字）"
            },
            {
              "path": "hero.description",
              "label": "介绍文字",
              "type": "textarea",
              "rows": 3,
              "full": true
            },
            {
              "path": "hero.primaryCta.label",
              "label": "主按钮文字"
            },
            {
              "path": "hero.primaryCta.href",
              "label": "主按钮链接"
            },
            {
              "path": "hero.secondaryCta.label",
              "label": "次按钮文字"
            },
            {
              "path": "hero.secondaryCta.href",
              "label": "次按钮链接"
            }
          ]
        },
        {
          "title": "首屏亮点",
          "fields": [
            {
              "path": "hero.highlights",
              "type": "lines",
              "label": "亮点列表",
              "full": true,
              "help": "每行一条"
            }
          ]
        },
        {
          "title": "数据指标",
          "fields": [
            {
              "path": "stats",
              "type": "list",
              "itemTitle": "label",
              "addLabel": "添加指标",
              "fields": [
                {
                  "path": "value",
                  "label": "数值"
                },
                {
                  "path": "label",
                  "label": "说明"
                }
              ]
            }
          ]
        },
        {
          "title": "核心能力",
          "fields": [
            {
              "path": "capabilities",
              "type": "list",
              "itemTitle": "title",
              "addLabel": "添加能力",
              "fields": [
                {
                  "path": "icon",
                  "label": "图标",
                  "help": "design / code / integration"
                },
                {
                  "path": "title",
                  "label": "名称"
                },
                {
                  "path": "text",
                  "label": "描述",
                  "type": "textarea",
                  "rows": 3,
                  "full": true
                },
                {
                  "path": "tags",
                  "label": "标签",
                  "type": "lines",
                  "full": true
                }
              ]
            }
          ]
        },
        {
          "title": "首页各区块标题",
          "fields": [
            {
              "path": "home.capabilities.eyebrow",
              "label": "核心能力 · 英文标签"
            },
            {
              "path": "home.capabilities.title",
              "label": "核心能力 · 标题"
            },
            {
              "path": "home.capabilities.subtitle",
              "label": "核心能力 · 说明",
              "full": true
            },
            {
              "path": "home.about.eyebrow",
              "label": "关于我们 · 英文标签"
            },
            {
              "path": "home.about.title",
              "label": "关于我们 · 标题"
            },
            {
              "path": "home.about.subtitle",
              "label": "关于我们 · 说明",
              "full": true
            },
            {
              "path": "home.about.linkLabel",
              "label": "关于我们 · 链接文字"
            },
            {
              "path": "home.products.eyebrow",
              "label": "服务范围 · 英文标签"
            },
            {
              "path": "home.products.title",
              "label": "服务范围 · 标题"
            },
            {
              "path": "home.products.subtitle",
              "label": "服务范围 · 说明",
              "full": true
            },
            {
              "path": "home.products.linkLabel",
              "label": "服务范围 · 链接文字"
            },
            {
              "path": "home.cases.title",
              "label": "案例展示 · 标题"
            },
            {
              "path": "home.cases.subtitle",
              "label": "案例展示 · 说明",
              "full": true
            },
            {
              "path": "home.cases.linkLabel",
              "label": "案例展示 · 链接文字"
            },
            {
              "path": "home.process.title",
              "label": "交付流程 · 标题"
            },
            {
              "path": "home.process.subtitle",
              "label": "交付流程 · 说明",
              "full": true
            },
            {
              "path": "home.news.eyebrow",
              "label": "新闻中心 · 英文标签"
            },
            {
              "path": "home.news.title",
              "label": "新闻中心 · 标题"
            },
            {
              "path": "home.news.subtitle",
              "label": "新闻中心 · 说明",
              "full": true
            },
            {
              "path": "home.news.linkLabel",
              "label": "新闻中心 · 链接文字"
            }
          ]
        }
      ]
    },
    {
      "id": "about",
      "label": "关于我们",
      "groups": [
        {
          "title": "页面头部",
          "fields": [
            {
              "path": "pages.about.eyebrow",
              "label": "英文标签"
            },
            {
              "path": "pages.about.title",
              "label": "页面标题"
            },
            {
              "path": "pages.about.subtitle",
              "label": "页面说明",
              "full": true
            }
          ]
        },
        {
          "title": "公司介绍",
          "fields": [
            {
              "path": "about.lead",
              "label": "核心标语",
              "full": true
            },
            {
              "path": "about.paragraphs",
              "type": "lines",
              "label": "公司介绍段落",
              "full": true,
              "rows": 6,
              "help": "每行一段"
            },
            {
              "path": "about.vision",
              "label": "愿景",
              "type": "textarea",
              "rows": 3,
              "full": true
            },
            {
              "path": "about.mission",
              "label": "使命",
              "type": "textarea",
              "rows": 3,
              "full": true
            }
          ]
        },
        {
          "title": "企业文化",
          "fields": [
            {
              "path": "about.values",
              "type": "list",
              "itemTitle": "title",
              "addLabel": "添加价值观",
              "fields": [
                {
                  "path": "title",
                  "label": "标题"
                },
                {
                  "path": "text",
                  "label": "说明",
                  "type": "textarea",
                  "rows": 2,
                  "full": true
                }
              ]
            }
          ]
        },
        {
          "title": "发展历程",
          "fields": [
            {
              "path": "about.timeline",
              "type": "list",
              "itemTitle": "year",
              "addLabel": "添加历程",
              "fields": [
                {
                  "path": "year",
                  "label": "年份"
                },
                {
                  "path": "title",
                  "label": "标题"
                },
                {
                  "path": "text",
                  "label": "说明",
                  "type": "textarea",
                  "rows": 2,
                  "full": true
                }
              ]
            }
          ]
        },
        {
          "title": "核心团队",
          "fields": [
            {
              "path": "about.team",
              "type": "list",
              "itemTitle": "name",
              "addLabel": "添加成员",
              "fields": [
                {
                  "path": "name",
                  "label": "姓名"
                },
                {
                  "path": "role",
                  "label": "职位"
                },
                {
                  "path": "bio",
                  "label": "简介",
                  "type": "textarea",
                  "rows": 2,
                  "full": true
                }
              ]
            }
          ]
        }
      ]
    },
    {
      "id": "products",
      "label": "服务范围",
      "groups": [
        {
          "title": "页面头部",
          "fields": [
            {
              "path": "pages.products.eyebrow",
              "label": "英文标签"
            },
            {
              "path": "pages.products.title",
              "label": "页面标题"
            },
            {
              "path": "pages.products.subtitle",
              "label": "页面说明",
              "full": true
            }
          ]
        },
        {
          "title": "服务列表",
          "fields": [
            {
              "path": "products",
              "type": "list",
              "itemTitle": "name",
              "addLabel": "添加服务",
              "fields": [
                {
                  "path": "id",
                  "label": "锚点 ID",
                  "help": "英文，如 website，用于页面锚点链接"
                },
                {
                  "path": "name",
                  "label": "服务名称"
                },
                {
                  "path": "icon",
                  "label": "图标",
                  "help": "web / mini / app / system / integration / game"
                },
                {
                  "path": "tagline",
                  "label": "一句话定位"
                },
                {
                  "path": "badge",
                  "label": "角标（可选）"
                },
                {
                  "path": "description",
                  "label": "服务描述",
                  "type": "textarea",
                  "rows": 3,
                  "full": true
                },
                {
                  "path": "features",
                  "label": "服务亮点",
                  "type": "lines",
                  "full": true,
                  "help": "每行一条"
                }
              ]
            }
          ]
        },
        {
          "title": "交付保障",
          "fields": [
            {
              "path": "productAdvantages",
              "type": "list",
              "itemTitle": "title",
              "addLabel": "添加优势",
              "fields": [
                {
                  "path": "title",
                  "label": "标题"
                },
                {
                  "path": "text",
                  "label": "说明",
                  "type": "textarea",
                  "rows": 2,
                  "full": true
                }
              ]
            }
          ]
        }
      ]
    },
    {
      "id": "solutions",
      "label": "解决方案",
      "groups": [
        {
          "title": "页面头部",
          "fields": [
            {
              "path": "pages.solutions.eyebrow",
              "label": "英文标签"
            },
            {
              "path": "pages.solutions.title",
              "label": "页面标题"
            },
            {
              "path": "pages.solutions.subtitle",
              "label": "页面说明",
              "full": true
            }
          ]
        },
        {
          "title": "行业方案",
          "fields": [
            {
              "path": "solutions",
              "type": "list",
              "itemTitle": "industry",
              "addLabel": "添加行业方案",
              "fields": [
                {
                  "path": "id",
                  "label": "锚点 ID",
                  "help": "英文，如 finance"
                },
                {
                  "path": "icon",
                  "label": "图标",
                  "help": "manufacturing / retail / medical / education / logistics / city"
                },
                {
                  "path": "industry",
                  "label": "行业名称"
                },
                {
                  "path": "description",
                  "label": "方案描述",
                  "type": "textarea",
                  "rows": 3,
                  "full": true
                },
                {
                  "path": "points",
                  "label": "方案要点",
                  "type": "lines",
                  "full": true,
                  "help": "每行一条"
                }
              ]
            }
          ]
        },
        {
          "title": "合作流程",
          "fields": [
            {
              "path": "process",
              "type": "list",
              "itemTitle": "title",
              "addLabel": "添加流程",
              "fields": [
                {
                  "path": "step",
                  "label": "步骤编号"
                },
                {
                  "path": "title",
                  "label": "标题"
                },
                {
                  "path": "text",
                  "label": "说明",
                  "type": "textarea",
                  "rows": 2,
                  "full": true
                }
              ]
            }
          ]
        }
      ]
    },
    {
      "id": "cases",
      "label": "案例展示",
      "groups": [
        {
          "title": "页面头部",
          "fields": [
            {
              "path": "pages.cases.eyebrow",
              "label": "英文标签"
            },
            {
              "path": "pages.cases.title",
              "label": "页面标题"
            },
            {
              "path": "pages.cases.subtitle",
              "label": "页面说明",
              "full": true
            }
          ]
        },
        {
          "title": "客户案例",
          "fields": [
            {
              "path": "cases",
              "type": "list",
              "itemTitle": "title",
              "addLabel": "添加案例",
              "fields": [
                {
                  "path": "industry",
                  "label": "所属行业"
                },
                {
                  "path": "id",
                  "label": "详情页 ID",
                  "help": "英文，如 retail-mall，用于 /cases/xxx.html"
                },
                {
                  "path": "title",
                  "label": "案例标题",
                  "full": true
                },
                {
                  "path": "description",
                  "label": "案例描述",
                  "type": "textarea",
                  "rows": 3,
                  "full": true
                },
                {
                  "path": "images",
                  "label": "案例图片",
                  "type": "images",
                  "coverPath": "image",
                  "full": true,
                  "help": "可上传多张，第一张自动作为列表封面；建议 16:9 横幅图，单张最大 5MB；上传后点击保存生效"
                },
                {
                  "path": "metrics",
                  "type": "list",
                  "itemTitle": "label",
                  "addLabel": "添加数据指标",
                  "fields": [
                    {
                      "path": "value",
                      "label": "数值"
                    },
                    {
                      "path": "label",
                      "label": "说明"
                    }
                  ]
                }
              ]
            }
          ]
        },
        {
          "title": "客户评价",
          "fields": [
            {
              "path": "testimonials",
              "type": "list",
              "itemTitle": "name",
              "addLabel": "添加评价",
              "fields": [
                {
                  "path": "quote",
                  "label": "评价内容",
                  "type": "textarea",
                  "rows": 3,
                  "full": true
                },
                {
                  "path": "name",
                  "label": "客户名称"
                },
                {
                  "path": "role",
                  "label": "部门 / 职位"
                }
              ]
            }
          ]
        },
        {
          "title": "合作伙伴",
          "fields": [
            {
              "path": "partners",
              "type": "lines",
              "label": "合作伙伴名称",
              "full": true,
              "help": "每行一个"
            }
          ]
        }
      ]
    },
    {
      "id": "news",
      "label": "新闻中心",
      "groups": [
        {
          "title": "页面头部",
          "fields": [
            {
              "path": "pages.news.eyebrow",
              "label": "英文标签"
            },
            {
              "path": "pages.news.title",
              "label": "页面标题"
            },
            {
              "path": "pages.news.subtitle",
              "label": "页面说明",
              "full": true
            }
          ]
        },
        {
          "title": "新闻列表",
          "fields": [
            {
              "path": "news",
              "type": "list",
              "itemTitle": "title",
              "addLabel": "添加新闻",
              "fields": [
                {
                  "path": "date",
                  "label": "日期",
                  "placeholder": "2026-02-10"
                },
                {
                  "path": "category",
                  "label": "分类",
                  "placeholder": "公司动态 / 行业资讯 / 技术博客"
                },
                {
                  "path": "id",
                  "label": "锚点 ID"
                },
                {
                  "path": "title",
                  "label": "标题",
                  "full": true
                },
                {
                  "path": "summary",
                  "label": "摘要",
                  "type": "textarea",
                  "rows": 3,
                  "full": true
                },
                {
                  "path": "paragraphs",
                  "label": "正文段落",
                  "type": "lines",
                  "rows": 6,
                  "full": true,
                  "help": "每行一段，展开后显示"
                }
              ]
            }
          ]
        }
      ]
    },
    {
      "id": "careers",
      "label": "加入我们",
      "groups": [
        {
          "title": "页面头部",
          "fields": [
            {
              "path": "pages.careers.eyebrow",
              "label": "英文标签"
            },
            {
              "path": "pages.careers.title",
              "label": "页面标题"
            },
            {
              "path": "pages.careers.subtitle",
              "label": "页面说明",
              "full": true
            }
          ]
        },
        {
          "title": "团队介绍",
          "fields": [
            {
              "path": "careers.intro",
              "label": "介绍文字",
              "type": "textarea",
              "rows": 3,
              "full": true
            }
          ]
        },
        {
          "title": "员工福利",
          "fields": [
            {
              "path": "careers.benefits",
              "type": "list",
              "itemTitle": "title",
              "addLabel": "添加福利",
              "fields": [
                {
                  "path": "title",
                  "label": "标题"
                },
                {
                  "path": "text",
                  "label": "说明",
                  "type": "textarea",
                  "rows": 2,
                  "full": true
                }
              ]
            }
          ]
        },
        {
          "title": "热招职位",
          "fields": [
            {
              "path": "careers.positions",
              "type": "list",
              "itemTitle": "title",
              "addLabel": "添加职位",
              "fields": [
                {
                  "path": "id",
                  "label": "锚点 ID"
                },
                {
                  "path": "title",
                  "label": "职位名称"
                },
                {
                  "path": "city",
                  "label": "城市"
                },
                {
                  "path": "type",
                  "label": "类型",
                  "placeholder": "全职 / 实习"
                },
                {
                  "path": "department",
                  "label": "部门"
                },
                {
                  "path": "description",
                  "label": "职位描述",
                  "type": "textarea",
                  "rows": 3,
                  "full": true
                },
                {
                  "path": "requirements",
                  "label": "任职要求",
                  "type": "lines",
                  "rows": 4,
                  "full": true,
                  "help": "每行一条"
                }
              ]
            }
          ]
        },
        {
          "title": "表单选项",
          "fields": [
            {
              "path": "careers.educationOptions",
              "label": "学历选项",
              "type": "lines",
              "full": true,
              "help": "每行一个"
            },
            {
              "path": "careers.experienceOptions",
              "label": "工作年限选项",
              "type": "lines",
              "full": true,
              "help": "每行一个"
            }
          ]
        }
      ]
    },
    {
      "id": "contactPage",
      "label": "联系页",
      "groups": [
        {
          "title": "页面头部",
          "fields": [
            {
              "path": "pages.contact.eyebrow",
              "label": "英文标签"
            },
            {
              "path": "pages.contact.title",
              "label": "页面标题"
            },
            {
              "path": "pages.contact.subtitle",
              "label": "页面说明",
              "full": true
            }
          ]
        },
        {
          "title": "需求类型",
          "fields": [
            {
              "path": "contactPage.needTypes",
              "label": "可选项",
              "type": "lines",
              "full": true,
              "help": "每行一个"
            }
          ]
        },
        {
          "title": "常见问题",
          "fields": [
            {
              "path": "contactPage.faqs",
              "type": "list",
              "itemTitle": "q",
              "addLabel": "添加问题",
              "fields": [
                {
                  "path": "q",
                  "label": "问题",
                  "full": true
                },
                {
                  "path": "a",
                  "label": "回答",
                  "type": "textarea",
                  "rows": 3,
                  "full": true
                }
              ]
            }
          ]
        }
      ]
    },
    {
      "id": "cta",
      "label": "底部转化区",
      "groups": [
        {
          "title": "各页底部的行动号召",
          "fields": [
            {
              "path": "cta.title",
              "label": "标题",
              "full": true
            },
            {
              "path": "cta.description",
              "label": "说明",
              "type": "textarea",
              "rows": 2,
              "full": true
            },
            {
              "path": "cta.primary.label",
              "label": "主按钮文字"
            },
            {
              "path": "cta.primary.href",
              "label": "主按钮链接"
            },
            {
              "path": "cta.secondary.label",
              "label": "次按钮文字"
            },
            {
              "path": "cta.secondary.href",
              "label": "次按钮链接"
            }
          ]
        }
      ]
    },
    {
      "id": "footer",
      "label": "页脚",
      "groups": [
        {
          "title": "页脚说明",
          "fields": [
            {
              "path": "footer.note",
              "label": "简介文字",
              "type": "textarea",
              "rows": 3,
              "full": true
            }
          ]
        },
        {
          "title": "页脚栏目",
          "fields": [
            {
              "path": "footer.columns",
              "type": "list",
              "itemTitle": "title",
              "addLabel": "添加栏目",
              "fields": [
                {
                  "path": "title",
                  "label": "栏目名称"
                },
                {
                  "path": "links",
                  "type": "list",
                  "itemTitle": "label",
                  "addLabel": "添加链接",
                  "fields": [
                    {
                      "path": "label",
                      "label": "链接文字"
                    },
                    {
                      "path": "href",
                      "label": "链接地址"
                    }
                  ]
                }
              ]
            }
          ]
        }
      ]
    }
  ]
};
